'use strict';
const { SlashCommandBuilder, PermissionFlagsBits, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, MessageFlags, UserSelectMenuBuilder } = require('discord.js');
const GuildConfig        = require('../models/GuildConfig');
const Partner            = require('../models/Partner');
const ReviewSubmission   = require('../models/ReviewSubmission');
const ReviewRequest      = require('../models/ReviewRequest');
const { reviewCard, reviewResultCard, reviewStatusCard, errorCard, successCard, logCard } = require('../ui');
const { EMOJI } = require('../theme');
const { audit } = require('../utils/audit');
const { getReps } = require('../utils/partnerChannel');

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel() {
  return new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

// Temporary storage for multi-page review drafts: key = `${userId}:${partnerId}`, value = { answers: [], page: number }
const reviewDrafts = new Map();

module.exports = {
  data: new SlashCommandBuilder()
    .setName('review')
    .setDescription('Monthly partnership review system.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('send').setDescription('Manually send the monthly partnership review.')
      .addUserOption(o => o.setName('partner').setDescription('Send review to a specific partner (optional)').setAutocomplete(true)))
    .addSubcommand(s => s.setName('status').setDescription('Show review completion status for the current month.')),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();

    if (sub === 'send') {
      const targetPartner = interaction.options.getUser('partner');
      const result = await sendMonthlyReviews(interaction.client, interaction.guildId, targetPartner ? targetPartner.id : null);
      const failed = result.failed.length ? `\n**Failed:** ${result.failed.map(f => `• ${f.partner} (${f.reason})`).join('\n')}` : '';
      return interaction.editReply(successCard(`Monthly review sent to **${result.sent}** partner(s) (${result.skippedExisting} already had a pending review).${failed}`));
    }

    if (sub === 'status') {
      const { guildId } = interaction;
      const month = currentMonth();
      const partners = await Partner.find({ guildId });
      if (!partners.length) return interaction.editReply(errorCard('No partners found.'));

      const submissions = await ReviewSubmission.find({ guildId, month });
      const doneIds = new Set(submissions.map(s => s.partnerId.toString()));
      const done    = partners.filter(p => doneIds.has(p._id.toString()));
      const pending = partners.filter(p => !doneIds.has(p._id.toString()));

      return interaction.editReply(reviewStatusCard(monthLabel(), done, pending));
    }
  },
};

async function sendMonthlyReviews(client, targetGuildId = null, targetPartnerId = null) {
  const configs = targetGuildId
    ? await GuildConfig.find({ guildId: targetGuildId })
    : await GuildConfig.find({});

  const result = { sent: 0, skippedExisting: 0, failed: [] };
  for (const cfg of configs) {
    try {
      const partnerFilter = { guildId: cfg.guildId, status: { $in: ['active', 'probation'] } };
      if (targetPartnerId) partnerFilter._id = targetPartnerId;
      const partners = await Partner.find(partnerFilter);
      if (!partners.length) continue;

      const month = currentMonth();

      for (const partner of partners) {
        // Check if already sent this month
        const existing = await ReviewRequest.findOne({ guildId: cfg.guildId, partnerId: partner._id, month }).catch(() => null);
        if (existing) {
          result.skippedExisting++;
          continue;
        }

        // Resolve partner channel
        let channel = null;
        if (partner.channelId) {
          channel = await client.channels.fetch(partner.channelId).catch(() => null);
        }
        if (!channel) {
          await Partner.findByIdAndUpdate(partner._id, { channelMissing: true }).catch(() => {});
          result.failed.push({ partner: partner.name, reason: 'No partner channel' });
          if (cfg.logChannel) {
            const logCh = await client.channels.fetch(cfg.logChannel).catch(() => {});
            if (logCh) await logCh.send(errorCard(`Partner **${partner.name}** channel is missing or inaccessible.`)).catch(() => {});
          }
          continue;
        }

        const reps = getReps(partner);

        // Ping all reps
        await channel.send({ content: reps.map(r => `<@${r}>`).join(' '), allowedMentions: { users: reps } }).catch(() => {});

        // Send review card — use dweeb design if set, otherwise standard card
        const { renderMessage, getText } = require('../utils/texts');
        const { reviewCard } = require('../ui');
        const reviewText = getText(cfg, 'review_intro', { partner: partner.name, rep: reps.map(r => `<@${r}>`).join(', '), month });
        const systemRows = [];
        if (cfg.reviewMode === 'link' && cfg.reviewLink) {
          systemRows.push({ type: 2, style: 5, label: 'Complete Review', url: cfg.reviewLink });
        } else {
          systemRows.push({ type: 2, style: 1, custom_id: `review_start:${partner._id}`, label: 'Start Review' });
        }
        const rendered = renderMessage(cfg, 'review_intro', {
          partner: partner.name,
          rep: reps.map(r => `<@${r}>`).join(', '),
          reps: reps.map(r => `<@${r}>`).join(', '),
          month,
        }, systemRows);
        let messagePayload;
        if (rendered) {
          messagePayload = rendered;
        } else {
          messagePayload = reviewCard(partner, month, reviewText, cfg.reviewMode, cfg.reviewLink);
        }
        let msg;
        try {
          msg = await channel.send(messagePayload);
        } catch (err) {
          console.error(`[review] Failed to send to partner ${partner.name}:`, err.message);
          result.failed.push({ partner: partner.name, reason: err.message });
          continue;
        }

        if (!msg) {
          result.failed.push({ partner: partner.name, reason: 'Send returned no message' });
          continue;
        }

        result.sent++;

        // Create ReviewRequest only after successful send
        await ReviewRequest.findOneAndUpdate(
          { guildId: cfg.guildId, partnerId: partner._id, month },
          { guildId: cfg.guildId, partnerId: partner._id, month, status: 'pending', channelId: channel.id, messageId: msg.id, createdAt: new Date() },
          { upsert: true }
        ).catch(() => {});

        // Small pause to respect rate limits
        await new Promise(r => setTimeout(r, 500));
      }
    } catch (err) {
      console.error(`[review cron] Error for guild ${cfg.guildId}:`, err);
    }
  }
  return result;
}

async function handleReviewAutocomplete(interaction) {
  const focused = interaction.options.getFocused().toLowerCase();
  const partners = await Partner.find({ guildId: interaction.guildId, status: { $in: ['active', 'probation'] } });
  await interaction.respond(
    partners.filter(p => p.name.toLowerCase().includes(focused)).slice(0, 25).map(p => ({ name: p.name, value: p.id }))
  );
}

async function handleReviewStart(interaction) {
  const partnerId = interaction.customId.split(':')[1];
  const partner   = await Partner.findById(partnerId).catch(() => null);
  if (!partner) return interaction.reply(errorCard('Partner not found.'));

  const cfg = await GuildConfig.findOne({ guildId: interaction.guildId });
  const reps = getReps(partner);
  const isRep = reps.includes(interaction.user.id);
  const isStaffUser = require('../utils/permissions').isStaff(interaction.member, cfg);
  if (!isRep && !isStaffUser) {
    return interaction.reply(errorCard('Only the partner representative or staff can complete this review.'));
  }

  const month = currentMonth();
  const existing = await ReviewSubmission.findOne({ guildId: interaction.guildId, partnerId, month });
  if (existing) return interaction.reply(errorCard('You have already submitted a review for this month.'));

  const questions = (cfg?.reviewQuestions || []);

  if (questions.length === 0) {
    return interaction.reply(errorCard('No review questions configured. Ask an admin to set them via `/config`.'));
  }

  // Initialize draft for multi-page review
  const draftKey = `${interaction.user.id}:${partnerId}`;
  reviewDrafts.set(draftKey, { answers: [], page: 0, partnerId, questions });

  // Discord modals support max 5 text inputs. Split across pages if more.
  const page = parseInt(interaction.customId.split(':')[2] || '0', 10);
  const pageQuestions = questions.slice(page * 5, (page + 1) * 5);

  const modal = new ModalBuilder()
    .setCustomId(`review_submit:${partnerId}:${page}`)
    .setTitle(`Monthly Review — ${partner.name}`.slice(0, 45));

  for (let i = 0; i < pageQuestions.length; i++) {
    const qIdx = page * 5 + i;
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(`q${qIdx}`)
        .setLabel(pageQuestions[i].slice(0, 45))
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
    ));
  }

  // If more pages remain, add a continue button
  if (questions.length > (page + 1) * 5) {
    modal.addComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`review_continue:${partnerId}:${page + 1}`).setLabel('Continue → Next Page').setStyle(ButtonStyle.Primary)
    ));
  }

  return interaction.showModal(modal);
}

async function handleReviewSubmit(interaction) {
  const parts = interaction.customId.split(':');
  const partnerId = parts[1];
  const page = parseInt(parts[2] || '0', 10);
  const partner   = await Partner.findById(partnerId).catch(() => null);
  if (!partner) return interaction.reply(errorCard('Partner not found.'));

  const cfg = await GuildConfig.findOne({ guildId: interaction.guildId }).catch(() => null);
  const questions = (cfg?.reviewQuestions || []);
  const month     = currentMonth();

  // Collect answers from this page
  const pageAnswers = [];
  let qIdx = 0;
  while (true) {
    const val = interaction.fields.getTextInputValue(`q${page * 5 + qIdx}`);
    if (val === null || val === undefined) break;
    pageAnswers.push(val);
    qIdx++;
  }

  // Accumulate in draft
  const draftKey = `${interaction.user.id}:${partnerId}`;
  const draft = reviewDrafts.get(draftKey) || { answers: [], page: 0, partnerId, questions };
  draft.answers.push(...pageAnswers);
  reviewDrafts.set(draftKey, draft);

  // If more pages, show next modal
  if (pageAnswers.length > 0 && (page + 1) * 5 < questions.length) {
    const nextPage = page + 1;
    const nextPageQuestions = questions.slice(nextPage * 5, (nextPage + 1) * 5);
    const modal = new ModalBuilder()
      .setCustomId(`review_submit:${partnerId}:${nextPage}`)
      .setTitle(`Monthly Review — ${partner.name} (cont.)`.slice(0, 45));

    for (let i = 0; i < nextPageQuestions.length; i++) {
      const qi = nextPage * 5 + i;
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId(`q${qi}`)
          .setLabel(nextPageQuestions[i].slice(0, 45))
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      ));
    }
    return interaction.showModal(modal);
  }

  // Finalize: all answers collected
  const answers = draft.answers;
  reviewDrafts.delete(draftKey);

  // Idempotent: upsert so double-submit doesn't error
  await ReviewSubmission.findOneAndUpdate(
    { guildId: interaction.guildId, partnerId, month },
    { answers, submittedBy: interaction.user.id, submittedAt: new Date() },
    { upsert: true }
  );

  const card = reviewResultCard(partner, answers, questions, interaction.user.id);

  // Send to partner channel
  if (partner.channelId) {
    const ch = await interaction.client.channels.fetch(partner.channelId).catch(() => null);
    if (ch) await ch.send(card).catch(() => {});
  }
  // Send copy to log channel
  if (cfg?.logChannel) {
    const ch = await interaction.client.channels.fetch(cfg.logChannel).catch(() => null);
    if (ch) await ch.send(card).catch(() => {});
  }

  // Update ReviewRequest to done
  const ReviewRequest = require('../models/ReviewRequest');
  await ReviewRequest.findOneAndUpdate(
    { guildId: interaction.guildId, partnerId, month },
    { status: 'done', completedAt: new Date(), completedBy: interaction.user.id }
  ).catch(() => {});

  // Edit original card if messageId exists
  const rr = await ReviewRequest.findOne({ guildId: interaction.guildId, partnerId, month }).catch(() => null);
  if (rr?.messageId && partner.channelId) {
    const ch = await interaction.client.channels.fetch(partner.channelId).catch(() => null);
    if (ch) {
      const msg = await ch.messages.fetch(rr.messageId).catch(() => null);
      if (msg) await msg.edit(card).catch(() => {});
    }
  }

  await audit(interaction.guildId, interaction.user.id, 'review_submit', 'partner', partnerId, { month });
  return interaction.reply(successCard('Your review has been submitted. Thank you!'));
}

module.exports.sendMonthlyReviews = sendMonthlyReviews;
module.exports.handleReviewStart  = handleReviewStart;
module.exports.handleReviewSubmit = handleReviewSubmit;
module.exports.currentMonth       = currentMonth;

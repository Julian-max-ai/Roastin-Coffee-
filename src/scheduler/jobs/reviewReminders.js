'use strict';
const Partner = require('../../models/Partner');
const ReviewSubmission = require('../../models/ReviewSubmission');
const ReviewRequest = require('../../models/ReviewRequest');
const GuildConfig = require('../../models/GuildConfig');
const { card, logCard } = require('../../ui');
const { EMOJI, COLORS } = require('../../theme');
const { audit } = require('../../utils/audit');
const { getText, renderMessage } = require('../../utils/texts');
const { getReps, sendToPartner } = require('../../utils/partnerChannel');

const SLEEP = 500;

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function reviewRemindersJob(client, setLastRun) {
  const configs = await GuildConfig.find({ 'automation.reviewReminderDays': { $gt: 0 } }).catch(() => []);
  const now = new Date();

  for (const cfg of configs) {
    try {
      setLastRun('reviewReminders', cfg.guildId);
      const reminderDays = cfg.automation.reviewReminderDays ?? 7;
      const overdueDays = cfg.automation.reviewOverdueDays ?? 14;
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

      const requests = await ReviewRequest.find({ guildId: cfg.guildId, month }).catch(() => []);
      const reqMap = new Map(requests.map(r => [r.partnerId.toString(), r]));
      const submissions = await ReviewSubmission.find({ guildId: cfg.guildId, month }).catch(() => []);
      const doneIds = new Set(submissions.map(s => s.partnerId.toString()));
      const partners = await Partner.find({ guildId: cfg.guildId, status: { $in: ['active', 'probation'] } }).catch(() => []);

      // reviewForNewPartners: send review to new partners without a request this month
      if (cfg.automation?.reviewForNewPartners !== false) {
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const newPartners = await Partner.find({
          guildId: cfg.guildId,
          status: { $in: ['active', 'probation'] },
          addedAt: { $gte: oneDayAgo },
        }).catch(() => []);
        for (const np of newPartners) {
          try {
            const existing = await ReviewRequest.findOne({ guildId: cfg.guildId, partnerId: np._id, month }).catch(() => null);
            if (existing) continue;
            const channel = np.channelId ? await client.channels.fetch(np.channelId).catch(() => null) : null;
            if (!channel) continue;
            const reps = getReps(np);
            await channel.send({ content: reps.map(r => `<@${r}>`).join(' '), allowedMentions: { users: reps } }).catch(() => {});
            const { renderMessage } = require('../../utils/texts');
            const { reviewCard } = require('../../ui');
            const systemRows = [];
            if (cfg.reviewMode === 'link' && cfg.reviewLink) {
              systemRows.push({ type: 2, style: 5, label: 'Complete Review', url: cfg.reviewLink });
            } else {
              systemRows.push({ type: 2, style: 1, custom_id: `review_start:${np._id}`, label: 'Start Review' });
            }
            const rendered = renderMessage(cfg, 'review_intro', {
              partner: np.name,
              rep: reps.map(r => `<@${r}>`).join(', '),
              reps: reps.map(r => `<@${r}>`).join(', '),
              month,
            }, systemRows);
            let messagePayload;
            if (rendered) {
              messagePayload = rendered;
            } else {
              messagePayload = reviewCard(np, month, getText(cfg, 'review_intro', { partner: np.name, rep: reps.map(r => `<@${r}>`).join(', '), month }), cfg.reviewMode, cfg.reviewLink);
            }
            const msg = await channel.send(messagePayload).catch(() => null);
            if (msg) {
              await ReviewRequest.findOneAndUpdate(
                { guildId: cfg.guildId, partnerId: np._id, month },
                { guildId: cfg.guildId, partnerId: np._id, month, status: 'pending', channelId: channel.id, messageId: msg.id, createdAt: new Date() },
                { upsert: true }
              ).catch(() => {});
            }
            await sleep(SLEEP);
          } catch (err) {
            console.error('[scheduler] reviewForNewPartners error:', err.message);
          }
        }
      }

      for (const partner of partners) {
        try {
          const rr = reqMap.get(partner._id.toString());
          if (!rr) continue;
          if (doneIds.has(partner._id.toString())) continue;
          if (rr.status === 'done' || rr.status === 'skipped') continue;

          const reqAge = (now - new Date(rr.createdAt)) / (1000 * 60 * 60 * 24);

          // Resolve partner channel
          const partnerCh = partner.channelId ? await client.channels.fetch(partner.channelId).catch(() => null) : null;
          if (!partnerCh) continue;

          if (reqAge >= overdueDays && !rr.overdueAt) {
            // Overdue: notify staff
            if (cfg.logChannel) {
              const logCh = await client.channels.fetch(cfg.logChannel).catch(() => null);
              if (logCh) {
                await ReviewRequest.findByIdAndUpdate(rr._id, { overdueAt: now });
                const reps = getReps(partner);
                await logCh.send(card({
                  title: `${EMOJI.overdue} Review Overdue`,
                  description: getText(cfg, 'review_overdue', { partner: partner.name, rep: reps.map(r => `<@${r}>`).join(', '), month }) + ` (${overdueDays}+ days overdue).`,
                  color: COLORS.error,
                  buttons: [],
                  ephemeral: false,
                })).catch(() => {});
              }
            }
          } else if (partnerCh && reqAge >= reminderDays && !rr.remindedAt) {
            // Reminder
            await ReviewRequest.findByIdAndUpdate(rr._id, { remindedAt: now });
            const { renderMessage } = require('../../utils/texts');
            const systemRows = [];
            if (cfg.reviewMode === 'link' && cfg.reviewLink) {
              systemRows.push({ type: 2, style: 5, label: 'Complete Review', url: cfg.reviewLink });
            } else {
              systemRows.push({ type: 2, style: 1, custom_id: `review_start:${partner._id}`, label: 'Start Review' });
            }
            const reps = getReps(partner);
            const rendered = renderMessage(cfg, 'review_reminder', {
              partner: partner.name,
              rep: reps.map(r => `<@${r}>`).join(', '),
              reps: reps.map(r => `<@${r}>`).join(', '),
              month,
            }, systemRows);
            let reminderPayload;
            if (rendered) {
              reminderPayload = rendered;
            } else {
              reminderPayload = card({
              title: `${EMOJI.reminder} Review Reminder`,
              description: getText(cfg, 'review_reminder', { partner: partner.name, rep: reps.map(r => `<@${r}>`).join(', '), month }) +
                (cfg.reviewMode === 'link' && cfg.reviewLink
                  ? `\nLink: ${cfg.reviewLink}`
                  : '\nUse the "Start Review" button on the review card.'),
              color: COLORS.warning,
              buttons: [],
              ephemeral: false,
            });
            }
            await partnerCh.send({ ...reminderPayload, allowedMentions: { users: reps } }).catch(() => {});
          }
        } catch (err) {
          console.error('[scheduler] reviewReminder partner error:', err.message);
        }
        await sleep(SLEEP);
      }
    } catch (err) {
      console.error('[scheduler] reviewReminders guild error:', err.message);
    }
  }
}

module.exports = { reviewRemindersJob };

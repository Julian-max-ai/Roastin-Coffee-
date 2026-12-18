'use strict';
const {
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder,
  ThumbnailBuilder, SectionBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const { COLORS, EMOJI, BRAND, PRIORITY_COLOR, PRIORITY_EMOJI } = require('../theme');
const { ts, cap, strikeBar, truncate } = require('../utils/format');
const { getReps } = require('../utils/partnerChannel');

// ─── helpers ────────────────────────────────────────────────────────────────

function footer(branding = null) {
  const name = branding?.name || BRAND.name;
  const sub = branding?.sub || BRAND.sub;
  return new TextDisplayBuilder().setContent(
    `-# ${EMOJI.coffee} ${name} · ${sub} · ${ts(new Date(), 'R')}`
  );
}

function sep(divider = true) {
  return new SeparatorBuilder().setDivider(divider).setSpacing(1);
}

function buildContainer(parts, color = COLORS.primary, flags = MessageFlags.IsComponentsV2) {
  const container = new ContainerBuilder().setAccentColor(color);
  for (const c of parts) {
    if (c instanceof TextDisplayBuilder)      container.addTextDisplayComponents(c);
    else if (c instanceof SeparatorBuilder)   container.addSeparatorComponents(c);
    else if (c instanceof SectionBuilder)     container.addSectionComponents(c);
    else if (c instanceof ActionRowBuilder)   container.addActionRowComponents(c);
    else if (c instanceof MediaGalleryBuilder) container.addMediaGalleryComponents(c);
  }
  return { components: [container], flags };
}

/** Wraps components in a Container and returns a sendable payload */
function payload(components, color = COLORS.primary, flags = MessageFlags.IsComponentsV2) {
  return buildContainer(components, color, flags);
}

// ─── generic cards ──────────────────────────────────────────────────────────

function card({ title, description, color = COLORS.primary, fields = [], buttons = [], flags = MessageFlags.IsComponentsV2, branding = null, guildId = null }) {
  if (branding?.color) color = branding.color;
  const parts = [
    new TextDisplayBuilder().setContent(`## ${title}`),
    sep(),
  ];
  if (description) parts.push(new TextDisplayBuilder().setContent(truncate(description, 3800)));
  for (const f of fields) {
    parts.push(new TextDisplayBuilder().setContent(`**${f.name}**\n${truncate(f.value, 900)}`));
  }
  if (buttons.length) {
    const row = new ActionRowBuilder();
    for (const b of buttons) row.addComponents(b);
    parts.push(sep(false), row);
  }
  parts.push(sep(), footer(branding));
  return payload(parts, color, flags);
}

function successCard(msg, flags = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) {
  return card({ title: `${EMOJI.success} Success`, description: msg, color: COLORS.success, flags });
}

function errorCard(msg, flags = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) {
  return card({ title: `${EMOJI.error} Error`, description: msg, color: COLORS.error, flags });
}

function warningCard(msg, flags = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) {
  return card({ title: `${EMOJI.warning} Warning`, description: msg, color: COLORS.warning, flags });
}

function infoCard(title, description, flags = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) {
  return card({ title, description, color: COLORS.primary, flags });
}

// ─── partner cards ───────────────────────────────────────────────────────────

function partnerCard(partner, flags = MessageFlags.IsComponentsV2) {
  const buttons = [
    new ButtonBuilder().setLabel('Roblox Group').setURL(partner.robloxLink).setStyle(ButtonStyle.Link),
    new ButtonBuilder().setLabel('Discord Server').setURL(partner.discordInvite).setStyle(ButtonStyle.Link),
  ];
  const row = new ActionRowBuilder().addComponents(...buttons);
  const statusEmoji = EMOJI[partner.status] || EMOJI.active;
  const reps = getReps(partner);
  const parts = [
    new TextDisplayBuilder().setContent(`## ${EMOJI.partner} ${partner.name}`),
    sep(),
  ];
  if (BRAND.logoUrl) {
    parts.push(new SectionBuilder().addComponents(
      new TextDisplayBuilder().setContent(
        `${EMOJI.user} **Representative:** ${reps.map(r => `<@${r}>`).join(', ')}\n` +
        `${EMOJI.calendar} **Partner since:** ${ts(partner.addedAt, 'D')}\n` +
        `**Status:** ${statusEmoji} ${cap(partner.status)}`
      ),
      new ThumbnailBuilder().setUrl(BRAND.logoUrl),
    ));
  } else {
    parts.push(new TextDisplayBuilder().setContent(
      `${EMOJI.user} **Representative:** ${reps.map(r => `<@${r}>`).join(', ')}\n` +
      `${EMOJI.calendar} **Partner since:** ${ts(partner.addedAt, 'D')}\n` +
      `**Status:** ${statusEmoji} ${cap(partner.status)}`
    ));
  }
  parts.push(sep(false), row, sep(), footer());
  return payload(parts, COLORS.success, flags);
}

function partnerInfoCard(partner, infractions, lastReview, ticketCount, activeStrikes, strikeLimit) {
  const statusEmoji = EMOJI[partner.status] || EMOJI.active;
  const reps = getReps(partner);
  let desc =
    `${EMOJI.user} **Representative:** ${reps.map(r => `<@${r}>`).join(', ')}\n` +
    `${EMOJI.calendar} **Partner since:** ${ts(partner.addedAt, 'D')}\n` +
    `**Status:** ${statusEmoji} ${cap(partner.status)}\n\n` +
    `**Active Infractions:** ${strikeBar(activeStrikes, strikeLimit)}\n` +
    `**Tickets opened:** ${ticketCount}\n`;
  if (lastReview) {
    desc += `**Last review:** ${ts(lastReview.submittedAt, 'D')} by <@${lastReview.submittedBy}>\n`;
  }
  const buttons = [
    new ButtonBuilder().setLabel('Roblox Group').setURL(partner.robloxLink).setStyle(ButtonStyle.Link),
    new ButtonBuilder().setLabel('Discord Server').setURL(partner.discordInvite).setStyle(ButtonStyle.Link),
  ];
  return card({ title: `${EMOJI.partner} ${partner.name}`, description: desc, color: COLORS.success, buttons, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

function partnerListCards(partners, headerText) {
  const { isUrl } = require('./format');
  const messages = [];
  let parts = [new TextDisplayBuilder().setContent(headerText), sep()];
  let count = 2;

  for (const p of partners) {
    const statusEmoji = EMOJI[p.status] || EMOJI.active;
    const reps = getReps(p);
    const repsMention = reps.map(r => `<@${r}>`).join(', ');
    const textBlock = new TextDisplayBuilder().setContent(
      `**${p.name}** ${statusEmoji}\n${EMOJI.user} ${repsMention}`
    );
    const rowBlock = new ActionRowBuilder();
    if (isUrl(p.robloxLink)) rowBlock.addComponents(new ButtonBuilder().setLabel('Roblox').setURL(p.robloxLink).setStyle(ButtonStyle.Link));
    if (isUrl(p.discordInvite)) rowBlock.addComponents(new ButtonBuilder().setLabel('Discord').setURL(p.discordInvite).setStyle(ButtonStyle.Link));
    if (rowBlock.components.length === 0) continue; // skip partners with no valid links
    const sepBlock = sep(false);

    // Each partner = 5 components (TextDisplay + ActionRow + up to 2 Buttons + Separator)
    if (count + 5 + 2 > 40) {
      parts.push(sep(), new TextDisplayBuilder().setContent(`-# ${EMOJI.coffee} ${BRAND.name} · ${BRAND.sub}`));
      messages.push(buildContainer(parts));
      parts = [];
      count = 0;
    }
    parts.push(textBlock, rowBlock, sepBlock);
    count += 5;
  }
  parts.push(sep(), new TextDisplayBuilder().setContent(`-# ${EMOJI.coffee} ${BRAND.name} · ${BRAND.sub} · ${ts(new Date(), 'R')}`));
  messages.push(buildContainer(parts));
  return messages;
}

// ─── infraction cards ────────────────────────────────────────────────────────

function renderInfractionCard(infraction, partner, issuedBy, activeStrikes, strikeLimit, dmFailed = false, forRepresentative = false, cfg = null) {
  const { renderMessage } = require('./texts');
  const { EMOJI, COLORS } = require('./theme');
  const { INFRACTION_COLORS } = require('./theme');

  if (infraction.type === 'warning' || infraction.type === 'strike') {
    const key = infraction.type === 'warning' ? 'infraction_warning' : 'infraction_strike';
    const reps = getReps(partner);
    const vars = {
      partner: partner.name,
      rep: reps.length ? reps.map(r => `<@${r}>`).join(', ') : '',
      reason: infraction.reason,
    };
    const systemRows = forRepresentative
      ? [{ type: 2, style: 2, custom_id: `infraction_appeal:${infraction._id}`, label: 'Appeal', emoji: EMOJI.appeal }]
      : [];
    const rendered = renderMessage(cfg, key, vars, systemRows);
    if (rendered) return rendered;
  }

  return infractionCard(infraction, partner, issuedBy, activeStrikes, strikeLimit, dmFailed, forRepresentative, cfg);
}

function infractionCard(infraction, partner, issuedBy, activeStrikes, strikeLimit, dmFailed = false, forRepresentative = false, cfg = null) {
  const { INFRACTION_COLORS } = require('../theme');
  const color = INFRACTION_COLORS[infraction.type];
  const typeLabel = cap(infraction.type);
  const emoji = EMOJI[infraction.type];

  let desc =
    `${EMOJI.user} **Partner:** ${partner.name}\n` +
    `**Reason:** ${infraction.reason}\n` +
    `**Issued by:** <@${issuedBy}>\n` +
    `**Date:** ${ts(infraction.issuedAt, 'D')}\n` +
    `**ID:** \`${infraction._id}\``;

  if (infraction.type === 'strike') {
    desc += `\n\n**Strikes:** ${strikeBar(activeStrikes, strikeLimit)}`;
    if (activeStrikes >= strikeLimit) {
      const { getText } = require('../utils/texts');
      desc += `\n\n> ${EMOJI.warning} **${getText(cfg, 'infraction_strike', { partner: partner.name, rep: '', reason: infraction.reason })}**`;
    }
  }
  if (infraction.type === 'warning') {
    const { getText } = require('../utils/texts');
    desc += `\n\n> ${EMOJI.warning} **${getText(cfg, 'infraction_warning', { partner: partner.name, rep: '', reason: infraction.reason })}**`;
  }
  if (infraction.expiresAt) {
    desc += `\n-# Expires ${ts(infraction.expiresAt, 'D')}`;
  }
  if (dmFailed) desc += `\n\n-# DM could not be delivered to the representative.`;

  // C4: Appeal button only in DM variant
  const buttons = forRepresentative
    ? [
      new ButtonBuilder()
        .setCustomId(`infraction_appeal:${infraction._id}`)
        .setLabel('Appeal')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji(EMOJI.appeal),
    ]
    : [];

  return card({ title: `${emoji} ${typeLabel} Issued`, description: desc, color, buttons, ephemeral: false });
}

function infractionListCard(partner, infractions, page, totalPages, strikeCount, strikeLimit, filter = 'active') {
  const { INFRACTION_COLORS } = require('../theme');
  let desc = `**Partner:** ${partner.name}\n**Strikes:** ${strikeBar(strikeCount, strikeLimit)}\n**Filter:** ${filter}\n\n`;
  for (const inf of infractions) {
    const expired = inf.expired ? ' *(expired)*' : '';
    const removed = inf.removed ? ' *(removed)*' : '';
    desc +=
      `${EMOJI[inf.type]} **${cap(inf.type)}**${expired}${removed} — ${ts(inf.issuedAt, 'D')}\n` +
      `> ${inf.reason}\n` +
      `> By <@${inf.issuedBy}> · \`${inf._id}\`\n\n`;
  }
  if (totalPages > 1) desc += `-# Page ${page + 1}/${totalPages}`;
  return card({ title: `${EMOJI.report} Infractions — ${partner.name}`, description: desc, color: COLORS.dark, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

function infractionEscalationCard(partner, activeStrikes, strikeLimit, infractionId) {
  const desc =
    `${EMOJI.warning} **${partner.name}** has reached **${activeStrikes}/${strikeLimit}** strikes.\n\n` +
    `A staff decision is required.`;
  const buttons = [
    new ButtonBuilder().setCustomId(`infraction_terminate:${infractionId}`).setLabel('Issue Termination').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`infraction_dismiss:${infractionId}`).setLabel('Dismiss').setStyle(ButtonStyle.Secondary),
  ];
  return card({ title: `${EMOJI.strike} Strike Limit Reached — ${partner.name}`, description: desc, color: COLORS.termination, buttons, ephemeral: false });
}

function infractionAppealCard(infraction, partner, appealReason, appealerId) {
  const desc =
    `**Partner:** ${partner.name}\n` +
    `**Infraction:** ${cap(infraction.type)} — ${infraction.reason}\n` +
    `**Appealed by:** <@${appealerId}>\n\n` +
    `**Appeal reason:**\n> ${appealReason}`;
  const buttons = [
    new ButtonBuilder().setCustomId(`appeal_accept:${infraction._id}`).setLabel('Accept Appeal').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`appeal_reject:${infraction._id}`).setLabel('Reject Appeal').setStyle(ButtonStyle.Danger),
  ];
  return card({ title: `${EMOJI.appeal} Infraction Appeal — ${partner.name}`, description: desc, color: COLORS.warning, buttons, ephemeral: false });
}

// ─── ticket cards ────────────────────────────────────────────────────────────

function ticketWelcomeCard(type, user, claimedBy = null, priority = 'normal', ticketNumber = null) {
  const { PRIORITY_COLOR, PRIORITY_EMOJI } = require('../theme');
  let desc = `${type.welcomeText}\n\n**Please answer the following:**\n`;
  type.questions.forEach((q, i) => { desc += `\n**${i + 1}.** ${q}`; });
  if (claimedBy) desc += `\n\n-# ${EMOJI.claim} Claimed by <@${claimedBy}>`;
  if (priority !== 'normal') desc += `\n-# Priority: ${PRIORITY_EMOJI[priority]} ${cap(priority)}`;

  const claimBtn = claimedBy
    ? new ButtonBuilder().setCustomId('ticket_release').setLabel('Release').setStyle(ButtonStyle.Secondary).setEmoji(EMOJI.release)
    : new ButtonBuilder().setCustomId('ticket_claim').setLabel('Claim').setStyle(ButtonStyle.Secondary).setEmoji(EMOJI.claim);

  const closeRequestBtn = new ButtonBuilder().setCustomId('ticket_close_request').setLabel('Request Close').setStyle(ButtonStyle.Secondary).setEmoji(EMOJI.close);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_close').setLabel('Close Ticket').setStyle(ButtonStyle.Danger).setEmoji(EMOJI.close),
    claimBtn,
    closeRequestBtn,
  );
  const parts = [
    new TextDisplayBuilder().setContent(`## ${type.emoji} ${type.name}${ticketNumber ? ` — #${String(ticketNumber).padStart(4, '0')}` : ''}`),
    sep(),
    new TextDisplayBuilder().setContent(desc),
    sep(false),
    row,
    sep(),
    footer(),
  ];
  return payload(parts, PRIORITY_COLOR[priority] || COLORS.primary, MessageFlags.IsComponentsV2);
}

function ticketRatingCard(ticketChannelName, ticketId, cfg = null) {
  const { getText } = require('../utils/texts');
  const desc = getText(cfg, 'ticket_rating_prompt', { ticket: ticketChannelName }) + `\nYour ticket **${ticketChannelName}** has been closed.`;
  const row = new ActionRowBuilder().addComponents(
    ...[1, 2, 3, 4, 5].map(n =>
      new ButtonBuilder().setCustomId(`ticket_rate:${ticketId}:${n}`).setLabel(`${n} ${'⭐'.repeat(n)}`).setStyle(ButtonStyle.Secondary)
    )
  );
  const parts = [
    new TextDisplayBuilder().setContent(`## ${EMOJI.star} Rate Your Experience`),
    sep(),
    new TextDisplayBuilder().setContent(desc),
    sep(false),
    row,
    sep(),
    footer(),
  ];
  return payload(parts, COLORS.primary, MessageFlags.IsComponentsV2);
}

// ─── review cards ────────────────────────────────────────────────────────────

function reviewCard(partner, month, reviewText, mode, reviewLink = null) {
  const reps = getReps(partner);
  const desc =
    `${reviewText}\n\n` +
    `**Partner:** ${partner.name}\n` +
    `**Representative:** ${reps.map(r => `<@${r}>`).join(', ')}\n` +
    `${EMOJI.roblox} [Roblox Group](${partner.robloxLink}) · ${EMOJI.discord} [Discord](${partner.discordInvite})`;

  const buttons = [];
  if (mode === 'link' && reviewLink) {
    buttons.push(new ButtonBuilder().setLabel('Complete Review').setURL(reviewLink).setStyle(ButtonStyle.Link));
  } else {
    buttons.push(new ButtonBuilder().setCustomId(`review_start:${partner._id}`).setLabel('Start Review').setStyle(ButtonStyle.Primary));
  }

  return card({ title: `${EMOJI.review} Monthly Review — ${month}`, description: desc, color: COLORS.dark, buttons, ephemeral: false });
}

function reviewResultCard(partner, answers, questions, submittedBy) {
  let desc = `**Partner:** ${partner.name}\n**Submitted by:** <@${submittedBy}>\n\n`;
  questions.forEach((q, i) => {
    desc += `**${i + 1}. ${q}**\n> ${answers[i] ?? '*No answer*'}\n\n`;
  });
  return card({ title: `${EMOJI.review} Review Submitted — ${partner.name}`, description: desc, color: COLORS.success, ephemeral: false });
}

function reviewStatusCard(month, done, pending) {
  const total = done.length + pending.length;
  const bar = buildProgressBar(done.length, total);
  let desc = `**Month:** ${month}\n**Progress:** ${bar} ${done.length}/${total}\n\n`;
  if (done.length) desc += `**Completed ✅**\n${done.map(p => `> ${p.name}`).join('\n')}\n\n`;
  if (pending.length) desc += `**Pending ⏳**\n${pending.map(p => `> ${p.name}`).join('\n')}`;
  return card({ title: `${EMOJI.review} Review Status — ${month}`, description: desc, color: COLORS.dark, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

function buildProgressBar(done, total, len = 10) {
  if (total === 0) return '▱'.repeat(len);
  const filled = Math.round((done / total) * len);
  return '▰'.repeat(filled) + '▱'.repeat(len - filled);
}

// ─── event cards ─────────────────────────────────────────────────────────────

function eventRequestCard(req, submitter) {
  let desc =
    `**Type:** ${req.type}\n` +
    `**Date:** ${req.date}\n`;
  if (req.startsAt) desc += `**Starts:** ${ts(req.startsAt, 'F')} (${ts(req.startsAt, 'R')})\n`;
  desc += `\n${req.description}\n\n**Submitted by:** <@${submitter}>`;

  const buttons = [
    new ButtonBuilder().setCustomId(`event_approve:${req._id}`).setLabel('Approve').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`event_deny:${req._id}`).setLabel('Deny').setStyle(ButtonStyle.Danger),
  ];
  return card({ title: `${EMOJI.event} Event Request — ${req.title}`, description: desc, color: COLORS.warning, buttons, ephemeral: false });
}

function eventAnnouncementCard(req) {
  let desc =
    `**Type:** ${req.type}\n` +
    `**Date:** ${req.date}\n`;
  if (req.startsAt) desc += `**Starts:** ${ts(req.startsAt, 'F')} (${ts(req.startsAt, 'R')})\n`;
  desc += `\n${req.description}\n\n-# Hosted by <@${req.submitterId}>`;

  const buttons = [
    new ButtonBuilder().setCustomId(`event_interest:${req._id}`).setLabel('I\'m Interested').setStyle(ButtonStyle.Primary).setEmoji(EMOJI.interested),
  ];
  return card({ title: `${EMOJI.event} ${req.type} — ${req.title}`, description: desc, color: COLORS.success, buttons, ephemeral: false });
}

function eventAnnouncementCardWithCount(req, count) {
  let desc =
    `**Type:** ${req.type}\n` +
    `**Date:** ${req.date}\n`;
  if (req.startsAt) desc += `**Starts:** ${ts(req.startsAt, 'F')} (${ts(req.startsAt, 'R')})\n`;
  desc += `\n${req.description}\n\n-# Hosted by <@${req.submitterId}> · ${EMOJI.interested} ${count} interested`;

  const buttons = [
    new ButtonBuilder().setCustomId(`event_interest:${req._id}`).setLabel(`Interested (${count})`).setStyle(ButtonStyle.Primary).setEmoji(EMOJI.interested),
  ];
  return card({ title: `${EMOJI.event} ${req.type} — ${req.title}`, description: desc, color: COLORS.success, buttons, ephemeral: false });
}

function renderEventCard(req, status, decidedBy, reason = null, cfg = null) {
  const { renderMessage } = require('./texts');
  const { EMOJI, COLORS } = require('./theme');

  const key = status === 'approved' ? 'event_approved' : 'event_denied';
  const vars = {
    user: `<@${req.submitterId}>`,
    title: req.title,
    reason: reason || '',
  };
  const rendered = renderMessage(cfg, key, vars);
  if (rendered) return rendered;

  return eventDecisionCard(req, status, decidedBy, reason);
}

function eventDecisionCard(req, status, decidedBy, reason = null) {
  const statusLabel = status === 'approved' ? 'Approved' : 'Denied';
  const statusColor = status === 'approved' ? COLORS.success : COLORS.error;
  const statusEmoji = status === 'approved' ? EMOJI.success : EMOJI.error;

  let desc =
    `**Type:** ${req.type}\n` +
    `**Date:** ${req.date}\n`;
  if (req.startsAt) desc += `**Starts:** ${ts(req.startsAt, 'F')} (${ts(req.startsAt, 'R')})\n`;
  desc += `\n${req.description}\n\n`;
  desc += `**Submitted by:** <@${req.submitterId}>\n`;
  desc += `**${statusLabel} by:** <@${decidedBy}>\n`;
  if (reason) desc += `**Reason:** ${reason}\n`;

  return card({ title: `${EMOJI.event} Event ${statusLabel} — ${req.title}`, description: desc, color: statusColor, ephemeral: false });
}

// ─── config panel ────────────────────────────────────────────────────────────

function configPanel(cfg, rows = []) {
  const set = (v) => v ? `✅` : `⚠️`;
  const ch  = (id) => id ? `<#${id}>` : '*Not set*';
  const ro  = (ids) => ids?.length ? ids.map(r => `<@&${r}>`).join(', ') : '*Not set*';

  const fields = [
    { name: '📢 Announcement Channel', value: `${set(cfg?.announcementChannel)} ${ch(cfg?.announcementChannel)}` },

    { name: '📝 Log Channel',          value: `${set(cfg?.logChannel)} ${ch(cfg?.logChannel)}` },
    { name: '📃 Partner List Channel', value: `${set(cfg?.partnerListChannel)} ${ch(cfg?.partnerListChannel)}` },
    { name: '🎫 Ticket Category',      value: `${set(cfg?.ticketCategory)} ${ch(cfg?.ticketCategory)}` },
    { name: '👔 Public Relations Staff Roles',       value: `${set(cfg?.prStaffRoles?.length)} ${ro(cfg?.prStaffRoles)}` },
    { name: '🤝 Partner Rep Roles',    value: `${set(cfg?.partnerRepRoles?.length)} ${ro(cfg?.partnerRepRoles)}` },
    { name: '📋 Review Mode',          value: `${set(cfg?.reviewMode)} ${cfg?.reviewMode === 'dm' ? '💬 In-Discord Form' : '🔗 External Link'}` },
    { name: '🔗 Review Link',          value: `${set(cfg?.reviewLink)} ${cfg?.reviewLink ?? '*Not set*'}` },
  ];

  const complete = fields.filter(f => f.value.startsWith('✅')).length;
  let desc = `-# Setup ${complete}/${fields.length} complete\n\n`;
  for (const f of fields) desc += `${f.value} **${f.name}**\n`;
  if (!cfg?.logChannel) desc += `\n> ${EMOJI.warning} **Recommended:** Set a log channel to track all actions.`;

  const payload = card({ title: `${EMOJI.config} Server Configuration`, description: desc, color: COLORS.dark, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  if (rows.length) {
    payload.components = [...payload.components, ...rows];
  }
  return payload;
}

function automationPanel(cfg, rows = []) {
  const a = cfg?.automation || {};
  const on  = (v) => v ? '✅ On' : '❌ Off';
  const val = (v, unit = '') => `\`${v}${unit}\``;

  let desc =
    `**Ticket Inactivity Reminder:** ${on(a.ticketInactivityEnabled)} — after ${val(a.ticketInactivityHours ?? 24, 'h')}\n` +
    `**Ticket Auto-Close:** ${on(a.ticketAutoCloseEnabled)} — after ${val(a.ticketAutoCloseHours ?? 48, 'h')}\n` +
    `**Close Request Timeout:** ${val(a.ticketCloseRequestHours ?? 24, 'h')}\n` +
    `**Max Open Tickets/User:** ${val(a.maxOpenTicketsPerUser ?? 3)}\n` +
    `**Ticket Rating:** ${on(a.ticketRatingEnabled)}\n\n` +
    `**Infraction Expiry (Warning):** ${val(a.infractionExpiryWarning ?? 90, 'd')} *(0 = never)*\n` +
    `**Infraction Expiry (Strike):** ${val(a.infractionExpiryStrike ?? 180, 'd')} *(0 = never)*\n\n` +
    `**Review Reminder:** after ${val(a.reviewReminderDays ?? 7, 'd')}\n` +
    `**Review Overdue:** after ${val(a.reviewOverdueDays ?? 14, 'd')}\n\n` +
    `**Event Reminder:** ${val(a.eventReminderHours ?? 1, 'h')} before\n` +
    `**Anniversary Announcements:** ${on(a.anniversaryAnnouncements)}\n` +
    `**Invite Health Check:** ${on(a.inviteHealthCheck)}\n` +
    `**Auto-Assign Rep Roles:** ${on(a.autoAssignRepRoles)}\n` +
    `**Weekly Event Digest:** ${on(a.weeklyEventDigest)}`;

  const payload = card({ title: `${EMOJI.config} Automation Settings`, description: desc, color: COLORS.dark, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  if (rows.length) {
    payload.components = [...payload.components, ...rows];
  }
  return payload;
}

// ─── log card ────────────────────────────────────────────────────────────────

function logCard(title, description, color = COLORS.dark) {
  return card({ title: `${EMOJI.log} ${title}`, description, color, flags: MessageFlags.IsComponentsV2 });
}

// ─── stats card ──────────────────────────────────────────────────────────────
function statsCard(data) {
  const desc =
    `**Partners:** ${data.totalPartners} (${data.activePartners} active, ${data.probationPartners} probation)\n` +
    `**Open Tickets:** ${data.openTickets}\n` +
    `**Tickets This Month:** ${data.ticketsThisMonth}\n` +
    `**Avg. First Reply:** ${data.avgFirstReply}\n` +
    `**Review Completion:** ${buildProgressBar(data.reviewDone, data.reviewTotal)} ${data.reviewDone}/${data.reviewTotal}\n` +
    `**Active Infractions:** ${data.activeInfractions}\n` +
    `**Upcoming Events:** ${data.upcomingEvents}\n` +
    `-# Uptime: ${data.uptime}`;
  return card({ title: `${EMOJI.stats} Server Stats`, description: desc, color: COLORS.dark, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

// ─── doctor card ─────────────────────────────────────────────────────────────

function doctorCard(checks) {
  let desc = '';
  for (const c of checks) {
    desc += `${c.ok === true ? '✅' : c.ok === 'warn' ? '⚠️' : '❌'} **${c.name}**`;
    if (c.detail) desc += `\n> ${c.detail}`;
    desc += '\n';
  }
  const allOk = checks.every(c => c.ok === true);
  return card({ title: `${EMOJI.doctor} Bot Health Check`, description: desc, color: allOk ? COLORS.success : COLORS.warning, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

// ─── audit card ──────────────────────────────────────────────────────────────

function auditCard(entries, page, totalPages) {
  let desc = '';
  for (const e of entries) {
    const actor = e.actorId === 'system' ? 'System' : `<@${e.actorId}>`;
    desc += `${ts(e.createdAt, 'R')} **${e.action}** by ${actor}`;
    if (e.targetType) desc += ` · ${e.targetType}`;
    desc += '\n';
  }
  if (totalPages > 1) desc += `\n-# Page ${page + 1}/${totalPages}`;
  return card({ title: `${EMOJI.audit} Audit Log`, description: desc || '*No entries.*', color: COLORS.dark, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

module.exports = {
  payload, card, buildContainer, buildProgressBar,
  successCard, errorCard, warningCard, infoCard,
  partnerCard, partnerInfoCard, partnerListCards,
  infractionCard, renderInfractionCard, infractionListCard, infractionEscalationCard, infractionAppealCard,
  ticketWelcomeCard, ticketRatingCard,
  reviewCard, reviewResultCard, reviewStatusCard,
  eventRequestCard, eventAnnouncementCard, eventAnnouncementCardWithCount, eventDecisionCard, renderEventCard,
  configPanel, automationPanel, logCard,
  statsCard, doctorCard, auditCard, footer,
};

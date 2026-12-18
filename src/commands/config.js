'use strict';
const {
  SlashCommandBuilder, PermissionFlagsBits, MessageFlags,
  ActionRowBuilder, StringSelectMenuBuilder,
  ChannelSelectMenuBuilder, RoleSelectMenuBuilder,
  ButtonBuilder, ButtonStyle, ChannelType,
  ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const GuildConfig = require('../models/GuildConfig');
const { configPanel, automationPanel, successCard, errorCard } = require('../ui');
const { TEXT_DEFAULTS, getKeysByCategory, getText } = require('../utils/texts');
const { audit } = require('../utils/audit');

function mainMenu() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('cfg_category')
      .setPlaceholder('Select a category to configure...')
      .addOptions([
        { label: '📢 Channels', value: 'channels', description: 'Announcement, review, log, partner list, ticket category' },
        { label: '👥 Roles', value: 'roles', description: 'Public Relations staff and partner representative roles' },
        { label: '📋 Review System', value: 'review', description: 'Review mode, link and questions' },
        { label: '✏️ Custom Texts', value: 'texts', description: 'Partner list, ticket panel and review texts' },
        { label: '⚙️ Automation', value: 'automation', description: 'Ticket, infraction, review and event automation' },
        { label: '🔐 Rights', value: 'rights', description: 'Admin, Public Relations staff and partner rep roles' },
      ])
  );
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Open the server configuration panel.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const cfg = await GuildConfig.findOne({ guildId: interaction.guildId });
    await interaction.editReply(configPanel(cfg, [mainMenu()]));
  },
};

async function handleConfigInteraction(interaction) {
  const { guildId } = interaction;
  const isModal = interaction.isModalSubmit();

  // Defer before async DB work to prevent Discord interaction timeout (>3s).
  // Modal-opening interactions (showModal) must be called directly and are excluded.
  const opensModal =
    (interaction.isStringSelectMenu() && interaction.customId === 'cfg_auto_pick') ||
    (interaction.isStringSelectMenu() && interaction.customId === 'cfg_text_pick') ||
    (interaction.isButton() && interaction.customId === 'cfg_setReviewLink') ||
    (interaction.isButton() && interaction.customId === 'cfg_setReviewQuestions');

  if (isModal) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  } else if (!opensModal) {
    if (interaction.isButton() || interaction.isAnySelectMenu()) {
      await interaction.deferUpdate();
    }
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'cfg_category') {
    const cat = interaction.values[0];

    if (cat === 'channels') {
      return interaction.editReply(configPanel(await GuildConfig.findOne({ guildId }), [
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder().setCustomId('cfg_ch_pick').setPlaceholder('Which channel to set?').addOptions([
            { label: '📢 Announcement Channel', value: 'announcementChannel' },
            { label: '📝 Log Channel', value: 'logChannel' },
            { label: '📃 Partner List Channel', value: 'partnerListChannel' },
          ])
        ),
        new ActionRowBuilder().addComponents(
          new ChannelSelectMenuBuilder().setCustomId('cfg_ticketCategory').setPlaceholder('🎫 Ticket Category').addChannelTypes(ChannelType.GuildCategory)
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
        ),
      ]));
    }

    if (cat === 'roles') {
      return interaction.editReply(configPanel(await GuildConfig.findOne({ guildId }), [
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder().setCustomId('cfg_prStaffRoles').setPlaceholder('👔 Public Relations Staff Roles').setMinValues(1).setMaxValues(5)
        ),
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder().setCustomId('cfg_partnerRepRoles').setPlaceholder('🤝 Partner Rep Roles').setMinValues(1).setMaxValues(5)
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
        ),
      ]));
    }

    if (cat === 'review') {
      return interaction.editReply(configPanel(await GuildConfig.findOne({ guildId }), [
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder().setCustomId('cfg_reviewMode').setPlaceholder('Review mode...').addOptions([
            { label: '💬 In-Discord Form', value: 'dm', description: 'Bot sends a modal with questions' },
            { label: '🔗 External Link', value: 'link', description: 'Button links to Google Doc or form' },
          ])
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_setReviewLink').setLabel('🔗 Set Review Link').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('cfg_setReviewQuestions').setLabel('❓ Set Review Questions').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary),
        ),
      ]));
    }

    if (cat === 'texts') {
      const cfg = await GuildConfig.findOne({ guildId });
      return interaction.editReply(configPanel(await GuildConfig.findOne({ guildId }), [
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder().setCustomId('cfg_texts_category').setPlaceholder('Select a category...').addOptions([
            { label: '🎫 Tickets', value: 'tickets', description: 'Ticket welcome, claim, close, rating, inactivity, auto-close' },
            { label: '🤝 Partners', value: 'partners', description: 'Partner welcome, list header, anniversary, broken invite' },
            { label: '📋 Reviews', value: 'reviews', description: 'Review intro, reminder, overdue' },
            { label: '⚠️ Infractions', value: 'infractions', description: 'Warning, strike, appeal received/accepted/rejected' },
            { label: '📣 Events', value: 'events', description: 'Event approved, denied, reminder' },
          ])
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
        ),
      ]));
    }

    if (cat === 'rights') {
      const cfg = await GuildConfig.findOne({ guildId });
      return interaction.editReply(configPanel(cfg, [
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder().setCustomId('cfg_adminRoles').setPlaceholder('🔐 Admin Roles').setMinValues(0).setMaxValues(5)
        ),
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder().setCustomId('cfg_prStaffRoles').setPlaceholder('👔 Public Relations Staff Roles').setMinValues(0).setMaxValues(5)
        ),
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder().setCustomId('cfg_partnerRepRoles').setPlaceholder('🤝 Partner Rep Roles').setMinValues(0).setMaxValues(5)
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
        ),
      ]));
    }

    if (cat === 'automation') {
      const cfg = await GuildConfig.findOne({ guildId });
      return interaction.editReply(automationPanel(cfg, [
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder().setCustomId('cfg_auto_pick').setPlaceholder('Which setting to change?').addOptions([
            { label: 'Ticket Inactivity Reminder', value: 'ticketInactivityEnabled', description: 'Toggle on/off' },
            { label: 'Ticket Inactivity Hours', value: 'ticketInactivityHours', description: 'Set hours (0-720)' },
            { label: 'Ticket Auto-Close', value: 'ticketAutoCloseEnabled', description: 'Toggle on/off' },
            { label: 'Ticket Auto-Close Hours', value: 'ticketAutoCloseHours', description: 'Set hours (1-720)' },
            { label: 'Close Request Timeout', value: 'ticketCloseRequestHours', description: 'Set hours (1-720)' },
            { label: 'Max Open Tickets/User', value: 'maxOpenTicketsPerUser', description: 'Set count (1-10)' },
            { label: 'Ticket Rating', value: 'ticketRatingEnabled', description: 'Toggle on/off' },
            { label: 'Infraction Expiry (Warning)', value: 'infractionExpiryWarning', description: 'Set days (0=never)' },
            { label: 'Infraction Expiry (Strike)', value: 'infractionExpiryStrike', description: 'Set days (0=never)' },
            { label: 'Review Reminder Days', value: 'reviewReminderDays', description: 'Set days (0=never)' },
            { label: 'Review Overdue Days', value: 'reviewOverdueDays', description: 'Set days (0=never)' },
            { label: 'Event Reminder Hours', value: 'eventReminderHours', description: 'Set hours (0=never)' },
            { label: 'Anniversary Announcements', value: 'anniversaryAnnouncements', description: 'Toggle on/off' },
            { label: 'Invite Health Check', value: 'inviteHealthCheck', description: 'Toggle on/off' },
            { label: 'Auto-Assign Rep Roles', value: 'autoAssignRepRoles', description: 'Toggle on/off' },
            { label: 'Weekly Event Digest', value: 'weeklyEventDigest', description: 'Toggle on/off' },
          ])
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
        ),
      ]));
    }
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'cfg_texts_category') {
    const category = interaction.values[0];
    const keys = getKeysByCategory(category);
    const cfg = await GuildConfig.findOne({ guildId });
    const options = keys.map(key => {
      const entry = TEXT_DEFAULTS[key];
      const hasDesign = !!cfg?.designs?.[key];
      return {
        label: (entry?.label || key).slice(0, 100),
        value: key,
        description: `${hasDesign ? 'Mode: dweeb design' : 'Mode: text'} · ${(entry?.placeholders?.join(', ') || '')}`.slice(0, 100),
      };
    });
    return interaction.editReply(configPanel(cfg, [
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId(`cfg_text_pick:${category}`).setPlaceholder('Select a text to edit...').addOptions(options.slice(0, 25))
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('cfg_texts_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
      ),
    ]));
  }

  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('cfg_text_pick:')) {
    const key = interaction.values[0];
    const cfg = await GuildConfig.findOne({ guildId });
    const entry = TEXT_DEFAULTS[key];
    const hasDesign = !!cfg?.designs?.[key];
    const currentValue = cfg?.texts?.[key] ?? entry?.default ?? '';
    const designInfo = hasDesign ? `\n**Design:** dweeb design (set ${new Date(cfg.designs[key].updatedAt).toLocaleDateString()} by <@${cfg.designs[key].updatedBy}>)` : '';
    const rows = [
      new ButtonBuilder().setCustomId(`cfg_text_edit:${key}`).setLabel('✏️ Edit Text').setStyle(ButtonStyle.Secondary),
    ];
    if (entry?.designable) {
      if (hasDesign) {
        rows.push(new ButtonBuilder().setCustomId(`cfg_text_dweeb:${key}`).setLabel('🎨 Change Dweeb Design').setStyle(ButtonStyle.Secondary));
        rows.push(new ButtonBuilder().setCustomId(`cfg_text_remove:${key}`).setLabel('🗑️ Remove Design').setStyle(ButtonStyle.Danger));
        rows.push(new ButtonBuilder().setCustomId(`cfg_text_preview:${key}`).setLabel('👁️ Preview Design').setStyle(ButtonStyle.Primary));
      } else {
        rows.push(new ButtonBuilder().setCustomId(`cfg_text_dweeb:${key}`).setLabel('🎨 Use Dweeb Design').setStyle(ButtonStyle.Primary));
      }
    }
    rows.push(new ButtonBuilder().setCustomId('cfg_texts_back').setLabel('← Back to Categories').setStyle(ButtonStyle.Secondary));

    return interaction.editReply(configPanel(cfg, [
      new ActionRowBuilder().addComponents(rows.slice(0, 5)),
      rows.length > 5 ? new ActionRowBuilder().addComponents(rows.slice(5)) : null,
    ].filter(Boolean)));
  }

  if (interaction.isButton() && interaction.customId.startsWith('cfg_text_edit:')) {
    const key = interaction.customId.replace('cfg_text_edit:', '');
    const entry = TEXT_DEFAULTS[key];
    const cfg = await GuildConfig.findOne({ guildId });
    const modal = new ModalBuilder().setCustomId(`cfg_text_modal:${key}`).setTitle(`Edit ${entry?.label || key}`.slice(0, 45));
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('text_value').setLabel(entry?.label || key).setStyle(TextInputStyle.Paragraph).setValue(cfg?.texts?.[key] ?? entry?.default ?? '').setPlaceholder(entry?.placeholders?.join(', ') || '').setRequired(true)
    ));
    return interaction.showModal(modal);
  }

  if (interaction.isButton() && interaction.customId.startsWith('cfg_text_dweeb:')) {
    const key = interaction.customId.replace('cfg_text_dweeb:', '');
    const entry = TEXT_DEFAULTS[key];
    const modal = new ModalBuilder().setCustomId(`cfg_text_dweeb_modal:${key}`).setTitle(`Dweeb Design: ${entry?.label || key}`.slice(0, 45));
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('json_payload').setLabel('Paste dweeb JSON (from dweeb.faizo.net → Export → JSON)').setStyle(TextInputStyle.Paragraph).setPlaceholder('{"components": [...], "flags": 32768}').setRequired(true)
    ));
    return interaction.showModal(modal);
  }

  if (interaction.isButton() && interaction.customId.startsWith('cfg_text_remove:')) {
    const key = interaction.customId.replace('cfg_text_remove:', '');
    await GuildConfig.findOneAndUpdate({ guildId }, { $unset: { [`designs.${key}`]: '' } }, { upsert: true });
    await audit(guildId, interaction.user.id, 'design_removed', 'text', key);
    const cfg = await GuildConfig.findOne({ guildId });
    return interaction.editReply(successCard(`Design removed for **${TEXT_DEFAULTS[key]?.label || key}**. Back to text mode.`));
  }

  if (interaction.isButton() && interaction.customId.startsWith('cfg_text_preview:')) {
    const key = interaction.customId.replace('cfg_text_preview:', '');
    const cfg = await GuildConfig.findOne({ guildId });
    const { renderMessage } = require('../utils/texts');
    const previewVars = {
      user: '<@123456789>', staff: '<@987654321>', ticket: '1234', type: 'General',
      partner: 'Test Partner', rep: '<@123456789>', reps: '<@123456789>', month: 'November 2026',
      reason: 'Test reason', title: 'Test Event', date: '2026-11-26', hours: '24',
    };
    const rendered = renderMessage(cfg, key, previewVars);
    if (!rendered) {
      return interaction.reply({ content: 'No dweeb design found for this key.', flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({ ...rendered, flags: rendered.flags | MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && interaction.customId === 'cfg_texts_back') {
    const cfg = await GuildConfig.findOne({ guildId });
    return interaction.editReply(configPanel(cfg, [
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId('cfg_texts_category').setPlaceholder('Select a category...').addOptions([
          { label: '🎫 Tickets', value: 'tickets', description: 'Ticket welcome, claim, close, rating, inactivity, auto-close' },
          { label: '🤝 Partners', value: 'partners', description: 'Partner welcome, list header, anniversary, broken invite' },
          { label: '📋 Reviews', value: 'reviews', description: 'Review intro, reminder, overdue' },
          { label: '⚠️ Infractions', value: 'infractions', description: 'Warning, strike, appeal received/accepted/rejected' },
          { label: '📣 Events', value: 'events', description: 'Event approved, denied, reminder' },
        ])
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
      ),
    ]));
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'cfg_auto_pick') {
    const key = interaction.values[0];
    const cfg = await GuildConfig.findOne({ guildId });
    const a = cfg?.automation || {};
    const isBool = ['ticketInactivityEnabled','ticketAutoCloseEnabled','ticketRatingEnabled','anniversaryAnnouncements','inviteHealthCheck','autoAssignRepRoles','weeklyEventDigest'].includes(key);
    const current = a[key];

    if (isBool) {
      await interaction.deferUpdate();
      const newVal = !current;
      await GuildConfig.findOneAndUpdate({ guildId }, { [`automation.${key}`]: newVal }, { upsert: true });
      const updated = await GuildConfig.findOne({ guildId });
      return interaction.editReply(automationPanel(updated, [
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder().setCustomId('cfg_auto_pick').setPlaceholder('Which setting to change?').addOptions([
            { label: 'Ticket Inactivity Reminder', value: 'ticketInactivityEnabled', description: 'Toggle on/off' },
            { label: 'Ticket Inactivity Hours', value: 'ticketInactivityHours', description: 'Set hours (0-720)' },
            { label: 'Ticket Auto-Close', value: 'ticketAutoCloseEnabled', description: 'Toggle on/off' },
            { label: 'Ticket Auto-Close Hours', value: 'ticketAutoCloseHours', description: 'Set hours (1-720)' },
            { label: 'Close Request Timeout', value: 'ticketCloseRequestHours', description: 'Set hours (1-720)' },
            { label: 'Max Open Tickets/User', value: 'maxOpenTicketsPerUser', description: 'Set count (1-10)' },
            { label: 'Ticket Rating', value: 'ticketRatingEnabled', description: 'Toggle on/off' },
            { label: 'Infraction Expiry (Warning)', value: 'infractionExpiryWarning', description: 'Set days (0=never)' },
            { label: 'Infraction Expiry (Strike)', value: 'infractionExpiryStrike', description: 'Set days (0=never)' },
            { label: 'Review Reminder Days', value: 'reviewReminderDays', description: 'Set days (0=never)' },
            { label: 'Review Overdue Days', value: 'reviewOverdueDays', description: 'Set days (0=never)' },
            { label: 'Event Reminder Hours', value: 'eventReminderHours', description: 'Set hours (0=never)' },
            { label: 'Anniversary Announcements', value: 'anniversaryAnnouncements', description: 'Toggle on/off' },
            { label: 'Invite Health Check', value: 'inviteHealthCheck', description: 'Toggle on/off' },
            { label: 'Auto-Assign Rep Roles', value: 'autoAssignRepRoles', description: 'Toggle on/off' },
            { label: 'Weekly Event Digest', value: 'weeklyEventDigest', description: 'Toggle on/off' },
          ])
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
        ),
      ]));
    } else {
      const modal = new ModalBuilder().setCustomId(`cfg_auto_value:${key}`).setTitle(`Set ${key}`);
      const limits = {
        ticketInactivityHours: { label: 'Hours (0-720)', placeholder: 'e.g. 24' },
        ticketAutoCloseHours: { label: 'Hours (1-720)', placeholder: 'e.g. 48' },
        ticketCloseRequestHours: { label: 'Hours (1-720)', placeholder: 'e.g. 24' },
        maxOpenTicketsPerUser: { label: 'Count (1-10)', placeholder: 'e.g. 3' },
        infractionExpiryWarning: { label: 'Days (0=never)', placeholder: 'e.g. 90' },
        infractionExpiryStrike: { label: 'Days (0=never)', placeholder: 'e.g. 180' },
        reviewReminderDays: { label: 'Days (0=never)', placeholder: 'e.g. 7' },
        reviewOverdueDays: { label: 'Days (0=never)', placeholder: 'e.g. 14' },
        eventReminderHours: { label: 'Hours (0=never)', placeholder: 'e.g. 1' },
      };
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('auto_value').setLabel(limits[key]?.label || 'Value').setStyle(TextInputStyle.Short).setValue(String(current ?? '')).setPlaceholder(limits[key]?.placeholder || '').setRequired(true)
      ));
      return interaction.showModal(modal);
    }
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('cfg_auto_value:')) {
    const key = interaction.customId.replace('cfg_auto_value:', '');
    const raw = interaction.fields.getTextInputValue('auto_value');
    const num = parseInt(raw, 10);
    if (isNaN(num) || num < 0) return interaction.editReply(errorCard('Please enter a valid non-negative number.'));

    const maxMap = {
      ticketInactivityHours: 720, ticketAutoCloseHours: 720, ticketCloseRequestHours: 720,
      maxOpenTicketsPerUser: 10, infractionExpiryWarning: 3650, infractionExpiryStrike: 3650,
      reviewReminderDays: 365, reviewOverdueDays: 365, eventReminderHours: 8760,
    };
    const max = maxMap[key] ?? 999999;
    if (num > max) return interaction.editReply(errorCard(`Value must be ≤ ${max}.`));

    await GuildConfig.findOneAndUpdate({ guildId }, { [`automation.${key}`]: num }, { upsert: true });
    const updated = await GuildConfig.findOne({ guildId });
    return interaction.editReply(automationPanel(updated, [
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId('cfg_auto_pick').setPlaceholder('Which setting to change?').addOptions([
          { label: 'Ticket Inactivity Reminder', value: 'ticketInactivityEnabled', description: 'Toggle on/off' },
          { label: 'Ticket Inactivity Hours', value: 'ticketInactivityHours', description: 'Set hours (0-720)' },
          { label: 'Ticket Auto-Close', value: 'ticketAutoCloseEnabled', description: 'Toggle on/off' },
          { label: 'Ticket Auto-Close Hours', value: 'ticketAutoCloseHours', description: 'Set hours (1-720)' },
          { label: 'Close Request Timeout', value: 'ticketCloseRequestHours', description: 'Set hours (1-720)' },
          { label: 'Max Open Tickets/User', value: 'maxOpenTicketsPerUser', description: 'Set count (1-10)' },
          { label: 'Ticket Rating', value: 'ticketRatingEnabled', description: 'Toggle on/off' },
          { label: 'Infraction Expiry (Warning)', value: 'infractionExpiryWarning', description: 'Set days (0=never)' },
          { label: 'Infraction Expiry (Strike)', value: 'infractionExpiryStrike', description: 'Set days (0=never)' },
          { label: 'Review Reminder Days', value: 'reviewReminderDays', description: 'Set days (0=never)' },
          { label: 'Review Overdue Days', value: 'reviewOverdueDays', description: 'Set days (0=never)' },
          { label: 'Event Reminder Hours', value: 'eventReminderHours', description: 'Set hours (0=never)' },
          { label: 'Anniversary Announcements', value: 'anniversaryAnnouncements', description: 'Toggle on/off' },
          { label: 'Invite Health Check', value: 'inviteHealthCheck', description: 'Toggle on/off' },
          { label: 'Auto-Assign Rep Roles', value: 'autoAssignRepRoles', description: 'Toggle on/off' },
          { label: 'Weekly Event Digest', value: 'weeklyEventDigest', description: 'Toggle on/off' },
        ])
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
      ),
    ]));
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'cfg_ch_pick') {
    const key = interaction.values[0];
    return interaction.editReply(configPanel(await GuildConfig.findOne({ guildId }), [
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder().setCustomId(`cfg_channel:${key}`).setPlaceholder('Select channel...').addChannelTypes(ChannelType.GuildText)
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('cfg_back').setLabel('← Back').setStyle(ButtonStyle.Secondary)
      ),
    ]));
  }

  if (interaction.isChannelSelectMenu()) {
    const key = interaction.customId.startsWith('cfg_channel:')
      ? interaction.customId.replace('cfg_channel:', '')
      : interaction.customId === 'cfg_ticketCategory' ? 'ticketCategory' : null;
    if (!key) return;
    await GuildConfig.findOneAndUpdate({ guildId }, { [key]: interaction.values[0] }, { upsert: true });
    const cfg = await GuildConfig.findOne({ guildId });
    return interaction.editReply(configPanel(cfg, [mainMenu()]));
  }

  if (interaction.isRoleSelectMenu()) {
    const key = interaction.customId;
    if (!['cfg_adminRoles', 'cfg_prStaffRoles', 'cfg_partnerRepRoles'].includes(key)) return;
    const field = key === 'cfg_adminRoles' ? 'adminRoles' : key.replace('cfg_', '');
    await GuildConfig.findOneAndUpdate({ guildId }, { [field]: interaction.values }, { upsert: true });
    const cfg = await GuildConfig.findOne({ guildId });
    return interaction.editReply(configPanel(cfg, [mainMenu()]));
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'cfg_reviewMode') {
    await GuildConfig.findOneAndUpdate({ guildId }, { reviewMode: interaction.values[0] }, { upsert: true });
    const cfg = await GuildConfig.findOne({ guildId });
    return interaction.editReply(configPanel(cfg, [mainMenu()]));
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'cfg_text_pick') {
    const key    = interaction.values[0];
    const cfg    = await GuildConfig.findOne({ guildId });
    const labels = { partnerListText: 'Partner List Text', ticketPanelText: 'Ticket Panel Text', reviewText: 'Review Message Text' };
    const modal  = new ModalBuilder().setCustomId(`cfg_text_modal:${key}`).setTitle(`Edit ${labels[key]}`.slice(0, 45));
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('text_value').setLabel(labels[key]).setStyle(TextInputStyle.Paragraph).setValue(cfg?.[key] ?? '').setRequired(true)
    ));
    return interaction.showModal(modal);
  }

  if (interaction.isButton() && interaction.customId === 'cfg_setReviewLink') {
    const cfg   = await GuildConfig.findOne({ guildId });
    const modal = new ModalBuilder().setCustomId('cfg_reviewLink_modal').setTitle('Set Review Link');
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('link_value').setLabel('Review Link (Google Doc, Form, etc.)').setStyle(TextInputStyle.Short).setValue(cfg?.reviewLink ?? '').setRequired(true)
    ));
    return interaction.showModal(modal);
  }

  if (interaction.isButton() && interaction.customId === 'cfg_setReviewQuestions') {
    return showReviewQuestionsPanel(interaction, guildId);
  }

  if (interaction.isButton() && interaction.customId.startsWith('cfg_rq:')) {
    const parts = interaction.customId.split(':');
    const action = parts[1];
    const cfg = await GuildConfig.findOne({ guildId });
    const questions = cfg?.reviewQuestions || [];

    if (action === 'add') {
      if (questions.length >= 10) {
        return interaction.reply({ content: 'Maximum 10 questions reached.', flags: MessageFlags.Ephemeral });
      }
      const modal = new ModalBuilder().setCustomId('cfg_rq_add_modal').setTitle('Add Review Question');
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('rq_text').setLabel('Question text').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(45)
      ));
      return interaction.showModal(modal);
    }
    if (action === 'edit') {
      const select = new StringSelectMenuBuilder().setCustomId('cfg_rq_edit_select').setPlaceholder('Select question to edit');
      questions.forEach((q, i) => {
        select.addOptions({ label: `${i + 1}. ${q}`.slice(0, 100), value: String(i) });
      });
      return interaction.editReply(configPanel(cfg, [
        new ActionRowBuilder().addComponents(select),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_setReviewQuestions').setLabel('← Back').setStyle(ButtonStyle.Secondary)
        ),
      ]));
    }
    if (action === 'delete') {
      const select = new StringSelectMenuBuilder().setCustomId('cfg_rq_delete_select').setPlaceholder('Select question to delete');
      questions.forEach((q, i) => {
        select.addOptions({ label: `${i + 1}. ${q}`.slice(0, 100), value: String(i) });
      });
      return interaction.editReply(configPanel(cfg, [
        new ActionRowBuilder().addComponents(select),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cfg_setReviewQuestions').setLabel('← Back').setStyle(ButtonStyle.Secondary)
        ),
      ]));
    }
    if (action === 'up' || action === 'down') {
      const idx = parseInt(parts[2], 10);
      if (action === 'up' && idx > 0) {
        [questions[idx - 1], questions[idx]] = [questions[idx], questions[idx - 1]];
      } else if (action === 'down' && idx < questions.length - 1) {
        [questions[idx + 1], questions[idx]] = [questions[idx], questions[idx + 1]];
      }
      await GuildConfig.findOneAndUpdate({ guildId }, { reviewQuestions: questions }, { upsert: true });
      await audit(guildId, interaction.user.id, 'review_questions_changed', 'config', guildId, { questions });
      return showReviewQuestionsPanel(interaction, guildId);
    }
    if (action === 'reset') {
      await GuildConfig.findOneAndUpdate({ guildId }, { reviewQuestions: ['How active was your group this month?', 'Any events hosted?', 'Any issues to report?'] }, { upsert: true });
      await audit(guildId, interaction.user.id, 'review_questions_changed', 'config', guildId, { questions: ['default'] });
      return showReviewQuestionsPanel(interaction, guildId);
    }
  }

  if (interaction.isModalSubmit()) {
    if (interaction.customId.startsWith('cfg_text_modal:')) {
      const key   = interaction.customId.replace('cfg_text_modal:', '');
      const value = interaction.fields.getTextInputValue('text_value');
      await GuildConfig.findOneAndUpdate({ guildId }, { [key]: value }, { upsert: true });
      return interaction.editReply(successCard('Text updated successfully.'));
    }
    if (interaction.customId.startsWith('cfg_text_dweeb_modal:')) {
      const key = interaction.customId.replace('cfg_text_dweeb_modal:', '');
      const entry = TEXT_DEFAULTS[key];
      if (!entry?.designable) {
        return interaction.editReply(errorCard('This text does not support dweeb designs.'));
      }
      let payload;
      try {
        payload = JSON.parse(interaction.fields.getTextInputValue('json_payload'));
        const { cleanPayload } = require('../commands/dweeb');
        payload = cleanPayload(payload);
        payload.flags = 32768;
      } catch {
        return interaction.editReply(errorCard('Invalid JSON. Please copy the exact JSON from dweeb.faizo.net.'));
      }
      await GuildConfig.findOneAndUpdate(
        { guildId },
        { $set: { [`designs.${key}`]: { json: payload, updatedAt: new Date(), updatedBy: interaction.user.id } } },
        { upsert: true }
      );
      await audit(guildId, interaction.user.id, 'design_set', 'text', key);
      return interaction.editReply(successCard(`Dweeb design saved for **${entry.label || key}**. Use "Preview" to test it.`));
    }
    if (interaction.customId === 'cfg_reviewLink_modal') {
      const value = interaction.fields.getTextInputValue('link_value');
      await GuildConfig.findOneAndUpdate({ guildId }, { reviewLink: value }, { upsert: true });
      return interaction.editReply(successCard('Review link updated.'));
    }
    if (interaction.customId.startsWith('cfg_rq_edit_modal:')) {
      const idx = parseInt(interaction.customId.split(':')[1], 10);
      const value = interaction.fields.getTextInputValue('rq_text');
      const cfg = await GuildConfig.findOne({ guildId });
      const questions = cfg?.reviewQuestions || [];
      questions[idx] = value.slice(0, 45);
      await GuildConfig.findOneAndUpdate({ guildId }, { reviewQuestions: questions }, { upsert: true });
      await audit(guildId, interaction.user.id, 'review_questions_changed', 'config', guildId, { questions });
      return showReviewQuestionsPanel(interaction, guildId);
    }
    if (interaction.customId === 'cfg_rq_add_modal') {
      const value = interaction.fields.getTextInputValue('rq_text');
      const cfg = await GuildConfig.findOne({ guildId });
      const questions = cfg?.reviewQuestions || [];
      if (questions.length >= 10) {
        return interaction.editReply(errorCard('Maximum 10 questions reached.'));
      }
      questions.push(value.slice(0, 45));
      await GuildConfig.findOneAndUpdate({ guildId }, { reviewQuestions: questions }, { upsert: true });
      await audit(guildId, interaction.user.id, 'review_questions_changed', 'config', guildId, { questions });
      return showReviewQuestionsPanel(interaction, guildId);
    }
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'cfg_rq_edit_select') {
    const idx = parseInt(interaction.values[0], 10);
    const cfg = await GuildConfig.findOne({ guildId });
    const questions = cfg?.reviewQuestions || [];
    const modal = new ModalBuilder().setCustomId(`cfg_rq_edit_modal:${idx}`).setTitle(`Edit Question ${idx + 1}`);
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('rq_text').setLabel('Question text').setStyle(TextInputStyle.Short).setValue(questions[idx] ?? '').setRequired(true).setMaxLength(45)
    ));
    return interaction.showModal(modal);
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'cfg_rq_delete_select') {
    const idx = parseInt(interaction.values[0], 10);
    const cfg = await GuildConfig.findOne({ guildId });
    const questions = cfg?.reviewQuestions || [];
    questions.splice(idx, 1);
    await GuildConfig.findOneAndUpdate({ guildId }, { reviewQuestions: questions }, { upsert: true });
    await audit(guildId, interaction.user.id, 'review_questions_changed', 'config', guildId, { questions });
    return showReviewQuestionsPanel(interaction, guildId);
  }

  if (interaction.isButton() && interaction.customId === 'cfg_back') {
    const cfg = await GuildConfig.findOne({ guildId });
    return interaction.editReply(configPanel(cfg, [mainMenu()]));
  }
}

async function showReviewQuestionsPanel(interaction, guildId) {
  const cfg = await GuildConfig.findOne({ guildId });
  const questions = cfg?.reviewQuestions || [];
  let desc = `**Review Questions** (${questions.length}/10)\n\n`;
  questions.forEach((q, i) => {
    desc += `${i + 1}. ${q}\n`;
  });
  if (questions.length === 0) desc += '*No questions set.*\n';
  desc += '\nUse the buttons below to manage questions.';

  const rows = [];
  const btnRow = new ActionRowBuilder();
  if (questions.length < 10) {
    btnRow.addComponents(new ButtonBuilder().setCustomId('cfg_rq:add').setLabel('Add').setStyle(ButtonStyle.Primary).setEmoji('➕'));
  }
  if (questions.length > 0) {
    btnRow.addComponents(new ButtonBuilder().setCustomId('cfg_rq:edit').setLabel('Edit').setStyle(ButtonStyle.Secondary).setEmoji('✏️'));
    btnRow.addComponents(new ButtonBuilder().setCustomId('cfg_rq:delete').setLabel('Delete').setStyle(ButtonStyle.Danger).setEmoji('🗑️'));
  }
  btnRow.addComponents(new ButtonBuilder().setCustomId('cfg_rq:reset').setLabel('Reset to Default').setStyle(ButtonStyle.Secondary));
  rows.push(btnRow);

  const moveRow = new ActionRowBuilder();
  questions.forEach((_, i) => {
    if (i > 0) moveRow.addComponents(new ButtonBuilder().setCustomId(`cfg_rq:up:${i}`).setLabel(`↑${i + 1}`).setStyle(ButtonStyle.Secondary));
    if (i < questions.length - 1) moveRow.addComponents(new ButtonBuilder().setCustomId(`cfg_rq:down:${i}`).setLabel(`↓${i + 1}`).setStyle(ButtonStyle.Secondary));
  });
  if (moveRow.components.length > 0) rows.push(moveRow);

  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('cfg_setReviewQuestions').setLabel('← Back').setStyle(ButtonStyle.Secondary)
  ));

  return interaction.editReply(configPanel(cfg, rows));
}

module.exports.handleConfigInteraction = handleConfigInteraction;

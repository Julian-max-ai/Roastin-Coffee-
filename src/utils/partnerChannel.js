'use strict';
const Partner = require('../models/Partner');
const GuildConfig = require('../models/GuildConfig');

async function resolvePartnerChannel(guild, partner, cfg) {
  if (partner?.channelId) {
    const ch = await guild.channels.fetch(partner.channelId).catch(() => null);
    if (ch) return ch;
    // Channel deleted
    await Partner.findByIdAndUpdate(partner._id, { channelMissing: true }).catch(() => {});
  }
  return null;
}

function getReps(partner) {
  return (partner.representativeIds?.length ? partner.representativeIds : [partner.representativeId]).filter(Boolean);
}

async function sendToPartner(guild, partner, cfg, payload, { pingReps = false } = {}) {
  const channel = await resolvePartnerChannel(guild, partner, cfg);
  if (!channel) {
    // B7: Never log content to log channel - just mark partner as missing channel
    await Partner.findByIdAndUpdate(partner._id, { channelMissing: true }).catch(() => {});
    return null;
  }
  const reps = getReps(partner);
  const sendOpts = { ...payload };
  if (pingReps && reps.length) {
    sendOpts.content = reps.map(r => `<@${r}>`).join(' ');
    sendOpts.allowedMentions = { users: reps };
  }
  await channel.send(sendOpts).catch(() => {});
  return channel;
}

module.exports = { resolvePartnerChannel, sendToPartner, getReps };

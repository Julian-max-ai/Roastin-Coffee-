'use strict';
require('dotenv').config();
const http = require('http');
http.createServer((_, res) => res.end('OK')).listen(process.env.PORT || 3000);

const { Client, GatewayIntentBits, Collection } = require('discord.js');
const mongoose = require('mongoose');
const fs   = require('fs');
const path = require('path');
const cron = require('node-cron');

const intents = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages];
if (process.env.ENABLE_MESSAGE_CONTENT === 'true') intents.push(GatewayIntentBits.MessageContent);
const client = new Client({ intents });
client.commands = new Collection();

// Load commands (each in try/catch so one broken file never stops the bot)
for (const file of fs.readdirSync(path.join(__dirname, 'commands')).filter(f => f.endsWith('.js'))) {
  try {
    const cmd = require(path.join(__dirname, 'commands', file));
    if (cmd.data && cmd.execute) client.commands.set(cmd.data.name, cmd);
  } catch (err) {
    console.error(`[command load] ${file}: ${err.message}`);
  }
}

// Load events (each in try/catch so one broken file never stops the bot)
for (const file of fs.readdirSync(path.join(__dirname, 'events')).filter(f => f.endsWith('.js'))) {
  try {
    const ev = require(path.join(__dirname, 'events', file));
    client[ev.once ? 'once' : 'on'](ev.name, (...args) => ev.execute(...args, client));
  } catch (err) {
    console.error(`[event load] ${file}: ${err.message}`);
  }
}

// Global error handling — prevent worker crash
process.on('unhandledRejection', err => console.error('[unhandledRejection]', err));
process.on('uncaughtException',  err => console.error('[uncaughtException]', err));

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('Connected to MongoDB Atlas');
    const { runMigrations } = require('./utils/migration');
    await runMigrations().catch(err => console.error('[migration]', err));
    client.on('guildCreate', async (guild) => {
  try {
    const owner = await guild.fetchOwner().catch(() => null);
    if (owner) {
      await owner.send('Welcome! Run `/setup start` to configure the bot.').catch(() => {});
    }
  } catch {}
});

client.login(process.env.DISCORD_TOKEN);
  })
  .catch(err => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  });

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  const { startScheduler } = require('./scheduler');
  startScheduler(client);
  const { runCatchup } = require('./scheduler/catchup');
  await runCatchup(client).catch(err => console.error('[catchup]', err));

  // Populate branding cache
  try {
    const GuildConfig = require('./models/GuildConfig');
    const configs = await GuildConfig.find({ branding: { $ne: null } }).catch(() => []);
    for (const cfg of configs) {
      require('./utils/brandingCache').set(cfg.guildId, cfg.branding);
    }
  } catch {}
});

'use strict';
const ReviewRequest = require('../models/ReviewRequest');
const { sendMonthlyReviews } = require('../commands/review');

async function runCatchup(client) {
  try {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const configs = await require('../models/GuildConfig').find({}).catch(() => []);
    
    for (const cfg of configs) {
      try {
        // Per-partner: send review to active/probation partners without a request this month
        const partners = await require('../models/Partner').find({
          guildId: cfg.guildId,
          status: { $in: ['active', 'probation'] },
        }).catch(() => []);

        for (const partner of partners) {
          try {
            const existing = await ReviewRequest.findOne({ guildId: cfg.guildId, partnerId: partner._id, month }).catch(() => null);
            if (existing) continue;
            // Only catch up within first 3 days of month
            if (now.getDate() > 3) continue;
            await sendMonthlyReviews(client, cfg.guildId, partner._id.toString()).catch(err => console.error('[catchup]', err));
          } catch (err) {
            console.error('[catchup] partner error:', err.message);
          }
        }
      } catch (err) {
        console.error('[catchup] guild error:', err.message);
      }
    }
  } catch (err) {
    console.error('[catchup] error:', err.message);
  }
}

module.exports = { runCatchup };

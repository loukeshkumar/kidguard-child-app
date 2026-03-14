// src/routes/rules.js
const router = require('express').Router();
const { PrismaClient } = require('@prisma/client');
const { deviceTokenMiddleware } = require('../middleware/auth');
const notifyService = require('../services/notify');

const prisma = new PrismaClient();

// Helper: verify parent owns device
async function assertOwner(parentId, deviceId) {
  const device = await prisma.device.findFirst({ where: { id: deviceId, parentId } });
  if (!device) throw new Error('Not authorized');
  return device;
}

// GET /api/rules/:deviceId — parent fetches current rules
router.get('/:deviceId', async (req, res) => {
  try {
    await assertOwner(req.parentId, req.params.deviceId);
    const rule = await prisma.rule.findUnique({ where: { deviceId: req.params.deviceId } });
    if (!rule) return res.status(404).json({ error: 'Rules not found' });
    res.json(parseRule(rule));
  } catch (err) {
    res.status(403).json({ error: err.message });
  }
});

// PUT /api/rules/:deviceId — parent updates rules (full replace)
router.put('/:deviceId', async (req, res) => {
  try {
    await assertOwner(req.parentId, req.params.deviceId);
    const { internetSchedule, appRules, blockedCategories, blockedDomains, dailyLimitMins, appTimeLimits } = req.body;

    const updated = await prisma.rule.update({
      where: { deviceId: req.params.deviceId },
      data: {
        internetSchedule: JSON.stringify(internetSchedule ?? {}),
        appRules: JSON.stringify(appRules ?? []),
        blockedCategories: JSON.stringify(blockedCategories ?? []),
        blockedDomains: JSON.stringify(blockedDomains ?? []),
        dailyLimitMins: dailyLimitMins ?? 0,
        appTimeLimits: JSON.stringify(appTimeLimits ?? {}),
      }
    });

    // Push updated rules to child device via FCM
    const device = await prisma.device.findUnique({ where: { id: req.params.deviceId } });
    if (device.fcmToken) {
      await notifyService.sendRulesUpdate(device.fcmToken, parseRule(updated));
    }

    res.json(parseRule(updated));
  } catch (err) {
    console.error(err);
    res.status(403).json({ error: err.message });
  }
});

// GET /api/rules/device/sync — called by child app to pull latest rules
// Uses device token auth
router.get('/device/sync', deviceTokenMiddleware, async (req, res) => {
  const rule = await prisma.rule.findUnique({ where: { deviceId: req.deviceId } });
  if (!rule) return res.status(404).json({ error: 'No rules found' });
  res.json(parseRule(rule));
});

// POST /api/rules/:deviceId/override — parent grants temporary override
router.post('/:deviceId/override', async (req, res) => {
  try {
    await assertOwner(req.parentId, req.params.deviceId);
    const { durationMins = 30 } = req.body;
    const device = await prisma.device.findUnique({ where: { id: req.params.deviceId } });

    if (device.fcmToken) {
      await notifyService.sendOverride(device.fcmToken, durationMins);
    }
    res.json({ ok: true, durationMins });
  } catch (err) {
    res.status(403).json({ error: err.message });
  }
});

function parseRule(rule) {
  return {
    ...rule,
    internetSchedule: JSON.parse(rule.internetSchedule),
    appRules: JSON.parse(rule.appRules),
    blockedCategories: JSON.parse(rule.blockedCategories),
    blockedDomains: JSON.parse(rule.blockedDomains),
    appTimeLimits: JSON.parse(rule.appTimeLimits),
  };
}

module.exports = router;

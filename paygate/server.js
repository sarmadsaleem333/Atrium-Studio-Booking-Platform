const express = require('express');
const crypto = require('crypto');

const app = express();
app.use(express.json());

const PORT = 4000;
const SECRET = process.env.PAYGATE_SECRET || 'test-secret';
const CALLBACK_URL = process.env.PAYGATE_CALLBACK_URL || 'http://localhost:3000/api/paygate/webhook';
const CHAOS_MODE = process.env.PAYGATE_CHAOS === 'on';

const idempotencyStore = new Map();

function sendWebhook(chargeId, eventType, payload, customSecret = SECRET) {
  const deliveryId = crypto.randomUUID();
  const bodyString = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', customSecret).update(bodyString).digest('hex');

  console.log(`[Paygate] Sending webhook ${eventType} for ${chargeId} (Delivery: ${deliveryId})`);

  fetch(CALLBACK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Paygate-Delivery': deliveryId,
      'X-Paygate-Signature': signature
    },
    body: bodyString
  }).then(res => {
    console.log(`[Paygate] Webhook response: ${res.status}`);
  }).catch(err => {
    console.error(`[Paygate] Webhook delivery failed:`, err.message);
  });
}

function processWebhookWithChaos(chargeId, eventType, payload) {
  if (!CHAOS_MODE) {
    sendWebhook(chargeId, eventType, payload);
    return;
  }

  const rand = Math.random();

  // 2% Bad signature
  if (rand < 0.02) {
    sendWebhook(chargeId, eventType, payload, 'wrong-secret');
    return;
  }

  // 5% Delayed delivery
  if (rand < 0.07) {
    const delay = Math.floor(Math.random() * 30000) + 60000; // 60-90s
    setTimeout(() => sendWebhook(chargeId, eventType, payload), delay);
    return;
  }

  // Out of order delivery - we simulate by firing "succeeded" immediately, 
  // but if this is processing, we delay it. For simplicity, we just use random delays sometimes.
  if (rand < 0.12) { // 5% chance to delay slightly (simulating out-of-order)
    setTimeout(() => sendWebhook(chargeId, eventType, payload), 2000);
    return;
  }

  // 30% Duplicate delivery
  if (rand < 0.42) {
    sendWebhook(chargeId, eventType, payload);
    setTimeout(() => sendWebhook(chargeId, eventType, payload), 500);
    return;
  }

  // Normal delivery
  sendWebhook(chargeId, eventType, payload);
}

app.post('/charges', (req, res) => {
  const idempotencyKey = req.headers['idempotency-key'];
  if (!idempotencyKey) {
    return res.status(400).json({ error: 'Missing Idempotency-Key header' });
  }

  if (idempotencyStore.has(idempotencyKey)) {
    console.log(`[Paygate] Replayed charge request: ${idempotencyKey}`);
    return res.json(idempotencyStore.get(idempotencyKey));
  }

  const chargeId = `ch_${crypto.randomUUID()}`;
  const response = { id: chargeId, status: 'processing', amount: req.body.amount };
  
  idempotencyStore.set(idempotencyKey, response);

  const payload = {
    id: crypto.randomUUID(),
    type: 'charge.succeeded',
    charge_id: chargeId,
    occurred_at: new Date().toISOString()
  };

  if (CHAOS_MODE) {
    const rand = Math.random();
    
    // 25% Race-on-response (webhook BEFORE response)
    if (rand < 0.25) {
      console.log(`[Paygate] Chaos: Race-on-response for ${chargeId}`);
      processWebhookWithChaos(chargeId, 'charge.succeeded', payload);
      setTimeout(() => res.json(response), 1000); // Delay HTTP response
      return;
    }

    // 10% Transient 500
    if (rand < 0.35) {
      console.log(`[Paygate] Chaos: Transient 500 for ${chargeId}`);
      // Send webhook anyway because the charge actually processed internally
      processWebhookWithChaos(chargeId, 'charge.succeeded', payload);
      return res.status(500).json({ error: 'Internal Server Error (Chaos)' });
    }
  }

  // Normal flow
  res.json(response);
  processWebhookWithChaos(chargeId, 'charge.succeeded', payload);
});

app.post('/refunds', (req, res) => {
  const idempotencyKey = req.headers['idempotency-key'];
  if (!idempotencyKey) {
    return res.status(400).json({ error: 'Missing Idempotency-Key header' });
  }

  if (idempotencyStore.has(idempotencyKey)) {
    return res.json(idempotencyStore.get(idempotencyKey));
  }

  const refundId = `re_${crypto.randomUUID()}`;
  const response = { id: refundId, status: 'succeeded', charge_id: req.body.charge_id };
  idempotencyStore.set(idempotencyKey, response);

  const payload = {
    id: crypto.randomUUID(),
    type: 'charge.refunded',
    charge_id: req.body.charge_id,
    occurred_at: new Date().toISOString()
  };

  res.json(response);
  processWebhookWithChaos(req.body.charge_id, 'charge.refunded', payload);
});

app.listen(PORT, () => {
  console.log(`[Paygate] Mock Service listening on port ${PORT}`);
  console.log(`[Paygate] Chaos Mode: ${CHAOS_MODE ? 'ON' : 'OFF'}`);
});

// Usage (PowerShell):  $env:CONVEX_TO_N8N_SECRET="..." ; node scripts/send-test-event.mjs http://localhost:5678/webhook/lendloop-notify
// Expect: first 200, duplicate 200, bad signature 401 — and exactly ONE email in Mailpit.
import crypto from 'node:crypto';
const url = process.argv[2];
const secret = process.env.CONVEX_TO_N8N_SECRET;
if (!url || !secret) { console.error('Usage: CONVEX_TO_N8N_SECRET=... node send-test-event.mjs <webhookUrl>'); process.exit(1); }
const body = JSON.stringify({
  eventId: crypto.randomUUID(), type: 'loan.created', occurredAt: Date.now(),
  loan: { id: 'test', status: 'pending', startDate: '2026-12-20', endDate: '2026-12-22' },
  tool: { name: 'Test Drill' }, recipient: { firstName: 'Test', email: 'test@example.com' },
});
const t = Math.floor(Date.now() / 1000);
const good = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
const send = (sig) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-LendLoop-Signature': `t=${t},v1=${sig}` }, body });
console.log('first          ', (await send(good)).status);
console.log('duplicate      ', (await send(good)).status);
console.log('bad signature  ', (await send('0'.repeat(64))).status);
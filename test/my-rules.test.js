// YOUR tests. Add at least 5 tests here for rules that the provided tests do not cover.
// Give each test a name that says which rule it checks (see docs/booking-rules.md).
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { slotAt, startServer } from './helpers/server.js';

const BASE_NOW = '2026-12-17T10:00:00+05:30'; // Thursday 17 Dec 2026, 10:00 IST

let app;
before(async () => { app = await startServer(BASE_NOW); });
beforeEach(() => { app.setNow(BASE_NOW); });
after(async () => { await app.close(); });

test('example: the health check answers', async () => {
  const res = await app.get('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
});

test('rule 1: Vijay Nagar has the 23:00 slot on Friday and not on Thursday', async () => {
  const friday = await app.get('/api/slots?pitch=VN-C1&date=2026-12-18');
  assert.equal(friday.status, 200);
  assert.ok(slotAt(friday.body, '23:00'), 'Friday should include 23:00-24:00');
  assert.equal(slotAt(friday.body, '23:00').end, '24:00');

  const thursday = await app.get('/api/slots?pitch=VN-C1&date=2026-12-17');
  assert.equal(thursday.status, 200);
  assert.equal(slotAt(thursday.body, '23:00'), undefined, 'Thursday must not include 23:00');
});

test('rule 2: Christmas Day adds the Rs 200 surcharge to Rau 5-a-side football', async () => {
  const res = await app.get('/api/slots?pitch=RAU-F1&date=2026-12-25');
  assert.equal(res.status, 200);
  assert.equal(slotAt(res.body, '12:00').pricePaise, 120000); // 100000 off-peak + 20000 surcharge
  assert.equal(slotAt(res.body, '17:00').pricePaise, 180000); // 160000 peak + 20000 surcharge
});

test('rule 3: a hold placed exactly 60 minutes before start succeeds', async () => {
  // BASE_NOW is 2026-12-17T10:00:00+05:30 -> 11:00 is exactly 60 minutes ahead
  const ok = await app.post('/api/holds', {
    slotId: 'VN-C1-2026-12-17-11',
    name: 'Aarav',
    phone: '9826000101',
  });
  assert.equal(ok.status, 201);

  // Move forward 1 minute -> 11:00 is 59 minutes ahead, must fail with TOO_SOON
  app.setNow('2026-12-17T10:01:00+05:30');
  const tooSoon = await app.post('/api/holds', {
    slotId: 'VN-C2-2026-12-17-11',
    name: 'Diya',
    phone: '9826000102',
  });
  assert.equal(tooSoon.status, 422);
  assert.equal(tooSoon.body.error.code, 'TOO_SOON');
});

test('rule 3: a phone number hold limit frees up when one hold expires', async () => {
  const phone = '9826000201';
  const h1 = await app.post('/api/holds', { slotId: 'VN-C1-2026-12-19-09', name: 'Kabir', phone });
  assert.equal(h1.status, 201);
  const h2 = await app.post('/api/holds', { slotId: 'VN-C1-2026-12-19-10', name: 'Kabir', phone });
  assert.equal(h2.status, 201);

  // Third active hold must fail
  const blocked = await app.post('/api/holds', { slotId: 'VN-C1-2026-12-19-11', name: 'Kabir', phone });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error.code, 'HOLD_LIMIT');

  // After 10 minutes both holds expire, so a new hold succeeds
  app.setNow('2026-12-17T10:10:00+05:30');
  const allowed = await app.post('/api/holds', { slotId: 'VN-C1-2026-12-19-11', name: 'Kabir', phone });
  assert.equal(allowed.status, 201);
});

test('rule 4: 12-digit 91... and 11-digit 0... phone forms count as the same person', async () => {
  const h1 = await app.post('/api/holds', {
    slotId: 'VN-C1-2026-12-20-08',
    name: 'Meera',
    phone: '919826000301',
  });
  assert.equal(h1.status, 201);

  const h2 = await app.post('/api/holds', {
    slotId: 'VN-C1-2026-12-20-09',
    name: 'Meera',
    phone: '09826000301',
  });
  assert.equal(h2.status, 201);

  const third = await app.post('/api/holds', {
    slotId: 'VN-C1-2026-12-20-10',
    name: 'Meera',
    phone: '98260 00301',
  });
  assert.equal(third.status, 409);
  assert.equal(third.body.error.code, 'HOLD_LIMIT');
});

test('rule 6: releasing a hold twice returns 204 and makes the slot free again', async () => {
  const hold = await app.post('/api/holds', {
    slotId: 'RAU-C1-2026-12-21-18',
    name: 'Rohan',
    phone: '9826000401',
  });
  assert.equal(hold.status, 201);

  const firstRelease = await app.del(`/api/holds/${hold.body.holdId}`);
  assert.equal(firstRelease.status, 204);

  const secondRelease = await app.del(`/api/holds/${hold.body.holdId}`);
  assert.equal(secondRelease.status, 204);

  const grid = await app.get('/api/slots?pitch=RAU-C1&date=2026-12-21');
  assert.equal(slotAt(grid.body, '18:00').status, 'free');
});

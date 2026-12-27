const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/http');

async function session(t) {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path, method = 'GET', body, raw = false) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body)
    });
    const data = response.headers.get('content-type').includes('application/json') ? await response.json() : await response.text();
    return { status: response.status, headers: response.headers, data };
  };
}

const payload = overrides => ({
  caseId: 'CS-1042',
  credential: 'valid',
  recipient: '+15550100123',
  route: 'standard',
  body: 'Synthetic collection notification',
  scenario: 'auth',
  idempotencyKey: 'test-key-1',
  ...overrides
});

test('authentication recovery retains original failures and correlation', async t => {
  const call = await session(t);
  const failed = await call('/api/messages', 'POST', payload({ credential: 'expired' }));
  assert.equal(failed.status, 401);
  assert.equal(failed.headers.get('x-correlation-id'), 'REQ-0001');
  assert.equal((await call('/api/messages', 'POST', payload())).status, 202);
  const state = (await call('/api/state')).data;
  assert.equal(state.requests[0].status, 401);
  assert.equal(state.metrics.acceptance, 50);
  assert.equal(state.metrics.delivered, 0);
});

test('acceptance and carrier failure are distinct; unaffected route delivers', async t => {
  const call = await session(t);
  const filtered = await call('/api/messages', 'POST', payload({ route: 'filtered' }));
  assert.equal(filtered.status, 202);
  await call('/api/advance', 'POST', {});
  const message = (await call(`/api/messages/${filtered.data.messageId}`)).data;
  assert.equal(message.status, 'undelivered');
  assert.equal(message.events[0].status, 'accepted');
  const standard = await call('/api/messages', 'POST', payload({ idempotencyKey: 'comparison' }));
  await call('/api/advance', 'POST', {});
  assert.equal((await call(`/api/messages/${standard.data.messageId}`)).data.status, 'delivered');
});

test('quota observes Retry-After and lab clock eligibility', async t => {
  const call = await session(t);
  const limited = await call('/api/messages', 'POST', payload({ scenario: 'quota' }));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '30');
  await call('/api/clock', 'POST', { seconds: 29 });
  assert.equal((await call('/api/messages', 'POST', payload({ scenario: 'quota' }))).status, 429);
  await call('/api/clock', 'POST', { seconds: 1 });
  assert.equal((await call('/api/messages', 'POST', payload({ scenario: 'quota' }))).status, 202);
});

test('timeout reconciles without duplicates and key conflicts fail account-wide', async t => {
  const call = await session(t);
  const timeout = await call('/api/messages', 'POST', payload({ scenario: 'timeout' }));
  assert.equal(timeout.status, 504);
  const retry = await call('/api/messages', 'POST', payload({ scenario: 'timeout', caseId: 'CS-1043' }));
  assert.equal(retry.data.messageId, timeout.data.messageId);
  assert.equal(retry.data.replayed, true);
  assert.equal((await call('/api/state')).data.messages.length, 1);
  assert.equal((await call('/api/messages', 'POST', payload({ body: 'Different' }))).status, 409);
});

test('validation, body limits, clock bounds and unknown methods fail closed', async t => {
  const call = await session(t);
  for (const invalid of [{ recipient: '+441234567890' }, { route: 'real' }, { body: '' }, { idempotencyKey: '?' }, { credential: 'secret' }, { body: 'a'.repeat(501) }]) {
    assert.equal((await call('/api/messages', 'POST', payload(invalid))).status, 422);
  }
  assert.equal((await call('/api/messages', 'POST', { body: 'x'.repeat(17000) })).status, 413);
  assert.equal((await call('/api/messages', 'POST', null)).status, 422);
  assert.equal((await call('/api/messages', 'POST', '{broken', true)).status, 400);
  assert.equal((await call('/api/state', 'DELETE')).status, 405);
  assert.equal((await call('/api/clock', 'POST', { seconds: -1 })).status, 422);
  assert.equal((await call('/unknown')).status, 404);
});

test('case persistence, transitions, evidence ownership and all drafts', async t => {
  const call = await session(t);
  const custom = await call('/api/cases', 'POST', { title: 'Custom incident' });
  assert.equal(custom.status, 201);
  assert.equal((await call(`/api/cases/${custom.data.id}`, 'PATCH', { status: 'Resolved' })).status, 409);
  await call(`/api/cases/${custom.data.id}`, 'PATCH', { status: 'Investigating', notes: 'Reproduced safely', priority: 'High' });
  assert.equal((await call('/api/state')).data.cases.at(-1).notes, 'Reproduced safely');
  assert.equal((await call(`/api/export?caseId=${custom.data.id}&type=email`)).status, 409);
  await call('/api/messages', 'POST', payload({ caseId: custom.data.id }));
  await call(`/api/cases/${custom.data.id}`, 'PATCH', { evidence: ['REQ-0001'] });
  for (const type of ['email', 'chat', 'phone', 'carrier', 'engineering']) {
    const draft = await call(`/api/export?caseId=${custom.data.id}&type=${type}`);
    assert.equal(draft.status, 200);
    assert.match(draft.data.text, /REQ-0001/);
    assert.match(draft.data.text, /PRACTICE PROJECT/);
  }
  assert.equal((await call('/api/cases/CS-1043', 'PATCH', { evidence: ['REQ-0001'] })).status, 422);
});

test('reset restores fixtures and clears session history', async t => {
  const call = await session(t);
  await call('/api/messages', 'POST', payload());
  await call('/api/reset', 'POST', {});
  const state = (await call('/api/state')).data;
  assert.equal(state.requests.length, 0);
  assert.equal(state.messages.length, 0);
  assert.equal(state.cases.length, 3);
});

test('static allowlist and same-origin CSP', async t => {
  const call = await session(t);
  for (const asset of ['/', '/styles.css', '/style-1.css', '/style-2.css', '/style-3.css', '/style-4.css', '/style-5.css', '/app.js', '/workspace.js', '/detail.js']) {
    const response = await call(asset);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-security-policy'), /connect-src 'self'/);
  }
  assert.equal((await call('/package.json')).status, 404);
  assert.equal((await call('/styles.css', 'POST', {})).status, 405);
});

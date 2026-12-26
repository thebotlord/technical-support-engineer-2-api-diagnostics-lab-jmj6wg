const initialTime = Date.parse('2026-06-18T09:00:00Z');

function createLab() {
  let state;
  function reset() {
    state = {
      clock: initialTime,
      requests: [],
      messages: [],
      cases: [
        { id: 'CS-1042', customer: 'Northstar Wholesale', title: 'Credential rotation interrupted traffic', scenario: 'auth', priority: 'High', status: 'Investigating', notes: '', evidence: [] },
        { id: 'CS-1043', customer: 'Meridian Connect', title: 'Accepted messages are not arriving', scenario: 'delivery', priority: 'High', status: 'Open', notes: '', evidence: [] },
        { id: 'CS-1044', customer: 'Atlas Messaging', title: 'Quota recovery & uncertain outcomes', scenario: 'quota', priority: 'Medium', status: 'Open', notes: '', evidence: [] }
      ]
    };
    return state;
  }
  reset();
  const stamp = () => new Date(state.clock).toISOString();
  function submit(input) {
    const { caseId, credential, recipient, route, body, idempotencyKey, scenario } = input;
    const errors = {};
    if (!state.cases.some(item => item.id === caseId)) errors.caseId = 'Choose an existing case.';
    if (!['valid', 'expired'].includes(credential)) errors.credential = 'Choose a lab credential.';
    if (!/^\+15550100\d{3}$/.test(recipient || '')) errors.recipient = 'Use +15550100 followed by three digits.';
    if (!['standard', 'filtered'].includes(route)) errors.route = 'Choose a supported local route.';
    if (typeof body !== 'string' || !body.trim() || body.length > 500) errors.body = 'Enter 1–500 characters.';
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(idempotencyKey || '')) errors.idempotencyKey = 'Use 3–64 letters, digits, underscores or hyphens.';
    if (!['auth', 'delivery', 'quota', 'timeout'].includes(scenario)) errors.scenario = 'Unknown scenario.';
    if (Object.keys(errors).length) return { status: 422, data: { error: 'validation_failed', fields: errors } };
    if (state.requests.length >= 500) return { status: 409, data: { error: 'session_full', explanation: 'Reset this bounded practice session.' } };
    const id = `REQ-${String(state.requests.length + 1).padStart(4, '0')}`;
    const fingerprint = JSON.stringify({ recipient, route, body });
    const prior = state.messages.find(message => message.key === idempotencyKey);
    let status = 202;
    let data;
    const headers = { 'X-Correlation-ID': id };
    if (credential === 'expired') {
      status = 401;
      data = { error: 'credentials_expired', explanation: 'Select the valid lab credential and retry.' };
    } else if (prior && prior.fingerprint !== fingerprint) {
      status = 409;
      data = { error: 'idempotency_conflict', explanation: 'This account key already belongs to another payload.' };
    } else if (prior) {
      data = { messageId: prior.id, status: prior.status, replayed: true };
    } else if (scenario === 'quota' && state.clock < initialTime + 30000) {
      status = 429;
      headers['Retry-After'] = String(Math.ceil((initialTime + 30000 - state.clock) / 1000));
      data = { error: 'quota_exceeded', retryAt: initialTime + 30000, explanation: 'Advance the lab clock before retrying.' };
    } else {
      const message = {
        id: `MSG-${String(state.messages.length + 1).padStart(4, '0')}`,
        caseId, key: idempotencyKey, fingerprint, route, recipient,
        status: 'pending', events: [{ at: stamp(), status: 'accepted', description: 'Upstream accepted the synthetic message.' }]
      };
      state.messages.push(message);
      data = { messageId: message.id, status: 'accepted' };
      if (scenario === 'timeout') {
        status = 504;
        data = { ...data, error: 'provider_timeout', explanation: 'Acceptance occurred before the response timed out. Reconcile with the same key.' };
      }
    }
    const request = { id, caseId, at: stamp(), input, status, headers, data, latency: status === 504 ? 3000 : 42, messageId: data.messageId };
    state.requests.push(request);
    return { status, data, headers, request };
  }
  function advance() {
    state.clock += 5000;
    for (const message of state.messages.filter(item => item.status === 'pending')) {
      message.status = message.route === 'filtered' ? 'undelivered' : 'delivered';
      message.events.push({ at: stamp(), status: message.status, description: message.route === 'filtered' ? 'Simulated carrier filter: CF-3007. Escalate with route evidence.' : 'Simulated delivery receipt confirmed.' });
    }
    return state;
  }
  function snapshot() {
    return { ...state, metrics: {
      attempts: state.requests.length,
      acceptance: state.requests.length ? Math.round(state.requests.filter(item => item.status === 202).length / state.requests.length * 100) : 0,
      delivered: state.messages.filter(item => item.status === 'delivered').length,
      unresolved: state.cases.filter(item => item.status !== 'Resolved').length
    } };
  }
  return { reset, submit, advance, snapshot, get state() { return state; } };
}

module.exports = { createLab };

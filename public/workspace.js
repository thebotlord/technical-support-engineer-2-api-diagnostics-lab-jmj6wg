import { $, model, currentCase, api, refresh, element, announce, action } from './app.js';

function selectedRequest() {
  const requests = model.state.requests.filter(item => item.caseId === model.caseId);
  return requests.find(item => item.id === model.requestId) || requests.at(-1);
}

export function renderWorkspace() {
  const item = currentCase();
  $('#context-id').textContent = item.id;
  $('#context-customer').textContent = item.customer;
  $('#context-title').textContent = item.title;
  const request = selectedRequest();
  const tabs = $('#request-tabs');
  tabs.replaceChildren();
  for (const entry of model.state.requests.filter(entry => entry.caseId === model.caseId)) {
    const button = element('button', entry.id === request?.id ? 'active' : '', entry.id);
    button.addEventListener('click', () => {
      model.requestId = entry.id;
      renderWorkspace();
    });
    tabs.append(button);
  }
  const content = $('#response-content');
  content.replaceChildren();
  content.className = request ? 'response-data' : 'empty';
  $('#response-status').textContent = request ? `${request.status === 202 ? '✓' : '⚠'} HTTP ${request.status}` : '○ Awaiting request';
  $('#response-status').className = `chip ${request ? (request.status === 202 ? 'success' : 'failure') : 'neutral'}`;
  if (!request) {
    content.append(element('span', 'empty-icon', '⌘'), element('strong', '', 'Your investigation starts here'), element('p', '', 'Submit the first synthetic request to see its response and delivery journey.'));
  } else {
    const meta = element('div', 'response-meta');
    meta.append(element('span', 'mono', request.id), element('span', '', `${request.latency}ms simulated latency`));
    const headers = element('pre', '', JSON.stringify(request.headers, null, 2));
    headers.setAttribute('aria-label', 'Response headers');
    const response = element('pre', '', JSON.stringify(request.data, null, 2));
    response.setAttribute('aria-label', 'JSON response');
    content.append(meta, element('h3', '', 'Response headers'), headers, element('h3', '', 'JSON response'), response, element('h3', '', 'Delivery timeline'));
    const message = model.state.messages.find(entry => entry.id === request.messageId);
    const timeline = element('ol', 'timeline');
    const events = message?.events || [{ at: request.at, status: 'rejected', description: 'No message accepted for this request. Correct the response error and retry.' }];
    for (const event of events) {
      const row = element('li');
      row.append(element('strong', '', `${event.status === 'undelivered' ? '⚠' : '○'} ${event.status}`), element('small', 'mono', event.at), element('span', '', event.description));
      timeline.append(row);
    }
    content.append(timeline);
  }
  const retryAt = request?.data.retryAt;
  $('#retry').disabled = model.busy || !request || (retryAt && model.state.clock < retryAt);
  $('#retry').textContent = retryAt && model.state.clock < retryAt ? `Retry in ${Math.ceil((retryAt - model.state.clock) / 1000)}s` : '↻ Retry request';
  $('#advance').disabled = model.busy || !model.state.messages.some(message => message.caseId === model.caseId && message.status === 'pending');
}

async function submit() {
  if (model.busy) return;
  const input = Object.fromEntries(new FormData($('#composer')));
  input.caseId = model.caseId;
  const errors = {};
  if (!/^\+15550100\d{3}$/.test(input.recipient)) errors.recipient = 'Use a synthetic number: +15550100123.';
  if (!input.body.trim() || input.body.length > 500) errors.body = 'Enter 1–500 characters.';
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(input.idempotencyKey)) errors.idempotencyKey = 'Use 3–64 letters, digits, underscores or hyphens.';
  for (const key of ['recipient', 'body', 'idempotencyKey', 'credential', 'route']) {
    $(`#${key}-error`).textContent = errors[key] || '';
    $(`#${key}`).setAttribute('aria-invalid', Boolean(errors[key]));
  }
  $('#form-error').textContent = '';
  if (Object.keys(errors).length) {
    $(`#${Object.keys(errors)[0]}`).focus();
    return;
  }
  model.busy = true;
  $('#composer').setAttribute('aria-busy', 'true');
  $('#submit').disabled = true;
  renderWorkspace();
  try {
    const result = await api('/api/messages', 'POST', input);
    $('#form-error').textContent = result.status >= 400 ? result.data.explanation || result.data.error : '';
    model.requestId = null;
    announce(`HTTP ${result.status}. ${result.data.explanation || 'Message accepted. Delivery is not yet confirmed.'}`);
    await refresh();
  } finally {
    model.busy = false;
    $('#composer').setAttribute('aria-busy', 'false');
    $('#submit').disabled = false;
    renderWorkspace();
  }
}

export function wireWorkspace() {
  $('#composer').addEventListener('submit', event => {
    event.preventDefault();
    action(submit);
  });
  $('#retry').addEventListener('click', () => action(submit));
  $('#new-key').addEventListener('click', () => {
    $('#idempotencyKey').value = `lab-${crypto.randomUUID().slice(0, 8)}`;
    announce('New idempotency key generated.');
  });
  $('#scenario').addEventListener('change', () => {
    $('#credential').value = $('#scenario').value === 'auth' ? 'expired' : 'valid';
    $('#route').value = $('#scenario').value === 'delivery' ? 'filtered' : 'standard';
    $('#new-key').click();
  });
  $('#advance').addEventListener('click', () => action(async () => {
    $('#advance').disabled = true;
    $('#advance').textContent = 'Processing delivery…';
    try {
      await api('/api/advance', 'POST', {});
      await refresh();
      announce('Delivery receipts processed. Inspect the independent delivery timeline.');
    } finally {
      $('#advance').textContent = '▷ Advance delivery';
    }
  }));
  $('#advance-clock').addEventListener('click', () => action(async () => {
    await api('/api/clock', 'POST', { seconds: 30 });
    await refresh();
    announce('Lab clock advanced thirty seconds. Retry eligibility updated.');
  }));
}

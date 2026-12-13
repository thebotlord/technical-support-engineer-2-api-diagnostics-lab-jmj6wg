import { renderWorkspace, wireWorkspace } from './workspace.js';
import { renderDetail, wireDetail } from './detail.js';

export const $ = selector => document.querySelector(selector);
export const model = { state: null, caseId: 'CS-1042', requestId: null, busy: false };
export const currentCase = () => model.state.cases.find(item => item.id === model.caseId);
export const announce = text => { $('#announcer').textContent = text; };

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export async function api(path, method = 'GET', body) {
  const response = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  return { status: response.status, data };
}

export async function refresh() {
  const result = await api('/api/state');
  if (result.status !== 200) throw new Error('Could not load lab state.');
  model.state = result.data;
  for (const key of ['attempts', 'acceptance', 'delivered', 'unresolved']) {
    $(`#metric-${key}`).textContent = model.state.metrics[key] + (key === 'acceptance' ? '%' : '');
  }
  $('#clock').textContent = `◷ ${new Date(model.state.clock).toISOString().replace('T', ' ').replace('.000Z', ' UTC')}`;
  renderQueue();
  renderWorkspace();
  renderDetail();
  renderActivity();
}

export function chooseCase(id) {
  model.caseId = id;
  model.requestId = null;
  const item = currentCase();
  $('#scenario').value = item.scenario;
  $('#credential').value = item.scenario === 'auth' ? 'expired' : 'valid';
  $('#route').value = item.scenario === 'delivery' ? 'filtered' : 'standard';
  $('#idempotencyKey').value = `lab-${item.id.toLowerCase()}-${model.state.requests.length + 1}`;
  $('#draft').value = '';
  $('#download-text').disabled = true;
  $('#download-json').disabled = true;
  renderQueue();
  renderWorkspace();
  renderDetail();
}

function renderQueue() {
  const list = $('#case-list');
  list.replaceChildren();
  const cases = model.state.cases.filter(item => (!$('#priority-filter').value || item.priority === $('#priority-filter').value) && (!$('#status-filter').value || item.status === $('#status-filter').value));
  $('#case-count').textContent = model.state.cases.length;
  for (const item of cases) {
    const button = element('button', `case-item ${item.id === model.caseId ? 'selected' : ''}`);
    button.setAttribute('aria-pressed', item.id === model.caseId);
    const top = element('span', 'case-top');
    top.append(element('span', 'mono', item.id), element('span', `chip ${item.priority === 'High' ? 'warning' : 'neutral'}`, `◉ ${item.priority}`));
    button.append(top, element('strong', '', item.customer), element('p', '', item.title), element('span', 'chip', `○ ${item.status}`));
    button.addEventListener('click', () => chooseCase(item.id));
    list.append(button);
  }
  if (!cases.length) {
    const empty = element('div', 'empty', 'No cases match these filters.');
    const clear = element('button', 'text-button', 'Reset filters');
    clear.addEventListener('click', () => {
      $('#priority-filter').value = '';
      $('#status-filter').value = '';
      renderQueue();
    });
    empty.append(clear);
    list.append(empty);
  }
}

function renderActivity() {
  const list = $('#activity-list');
  list.replaceChildren();
  if (!model.state.requests.length) list.textContent = 'No requests yet. Your diagnostic trail will appear here.';
  for (const request of model.state.requests.slice(-5).reverse()) {
    const row = element('div', 'activity-row');
    const link = element('button', '', `${request.id} ↗`);
    link.addEventListener('click', () => {
      chooseCase(request.caseId);
      model.requestId = request.id;
      renderWorkspace();
      $('#inspector-heading').scrollIntoView({ block: 'center' });
    });
    row.append(element('span', 'mono', request.at.slice(11, 19)), link, element('span', `chip ${request.status === 202 ? 'success' : 'failure'}`, `HTTP ${request.status}`), element('span', '', request.messageId || request.data.error));
    list.append(row);
  }
}

export async function action(work) {
  try {
    await work();
  } catch (error) {
    $('#form-error').textContent = 'Local service unavailable. Check that npm start is running, then try again.';
    announce(error.message);
  }
}

$('#priority-filter').addEventListener('change', renderQueue);
$('#status-filter').addEventListener('change', renderQueue);
$('#reset').addEventListener('click', () => $('#reset-dialog').showModal());
$('#reset-dialog').addEventListener('close', () => {
  if ($('#reset-dialog').returnValue === 'reset') action(async () => {
    await api('/api/reset', 'POST', {});
    model.caseId = 'CS-1042';
    model.requestId = null;
    await refresh();
    chooseCase(model.caseId);
    announce('Lab reset. Seeded cases restored.');
  });
  $('#reset').focus();
});
$('#new-case').addEventListener('click', () => $('#new-dialog').showModal());
$('#cancel-new').addEventListener('click', () => $('#new-dialog').close());
$('#new-dialog').addEventListener('close', () => $('#new-case').focus());
$('#new-form').addEventListener('submit', event => {
  event.preventDefault();
  action(async () => {
    const result = await api('/api/cases', 'POST', { title: $('#new-title').value });
    if (result.status !== 201) throw new Error(result.data.error);
    $('#new-dialog').close();
    await refresh();
    chooseCase(result.data.id);
    announce('Custom case created. Submit its first request to collect evidence.');
  });
});
wireWorkspace();
wireDetail();
action(async () => {
  await refresh();
  chooseCase(model.caseId);
});

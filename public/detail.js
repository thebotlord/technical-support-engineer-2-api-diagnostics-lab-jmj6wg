import { $, model, currentCase, api, refresh, element, announce, action } from './app.js';

const transitions = {
  Open: ['Investigating'],
  Investigating: ['Escalated', 'Resolved'],
  Escalated: ['Investigating', 'Resolved'],
  Resolved: ['Investigating']
};
let renderedCase;

export function renderDetail() {
  const item = currentCase();
  if (renderedCase !== item.id) $('#notes').value = item.notes;
  renderedCase = item.id;
  $('#case-priority').value = item.priority;
  const status = $('#case-status');
  status.replaceChildren();
  for (const value of [item.status, ...transitions[item.status]]) {
    const option = element('option', '', value);
    option.value = value;
    status.append(option);
  }
  $('#evidence-count').textContent = item.evidence.length;
  $('#generate').disabled = !item.evidence.length;
  const list = $('#evidence-list');
  list.replaceChildren();
  const requests = model.state.requests.filter(request => request.caseId === item.id);
  if (!requests.length) list.textContent = 'No evidence yet. Send a request to begin.';
  for (const request of requests) {
    const label = element('label');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = item.evidence.includes(request.id);
    checkbox.addEventListener('change', () => action(async () => {
      const evidence = checkbox.checked ? [...item.evidence, request.id] : item.evidence.filter(id => id !== request.id);
      await api(`/api/cases/${item.id}`, 'PATCH', { evidence });
      await refresh();
      announce('Evidence selection saved.');
    }));
    label.append(checkbox, document.createTextNode(`${request.id} · HTTP ${request.status}`));
    list.append(label);
  }
}

function download(format) {
  const item = currentCase();
  const text = $('#draft').value;
  const body = format === 'json' ? JSON.stringify({ practice: true, case: item, requests: model.state.requests.filter(request => item.evidence.includes(request.id)), messages: model.state.messages.filter(message => model.state.requests.some(request => item.evidence.includes(request.id) && request.messageId === message.id)), draft: text }, null, 2) : text;
  const blob = new Blob([body], { type: format === 'json' ? 'application/json' : 'text/plain' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${item.id}-${$('#export-type').value}.${format === 'json' ? 'json' : 'txt'}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  announce('Evidence downloaded locally. Nothing was sent.');
}

export function wireDetail() {
  $('#save-case').addEventListener('click', () => action(async () => {
    const result = await api(`/api/cases/${model.caseId}`, 'PATCH', { notes: $('#notes').value, status: $('#case-status').value, priority: $('#case-priority').value });
    if (result.status !== 200) throw new Error(result.data.error);
    await refresh();
    announce('Case notebook saved for this server session.');
    $('#save-case').textContent = '✓ Saved';
    setTimeout(() => { $('#save-case').textContent = 'Save notebook'; }, 1600);
  }));
  $('#generate').addEventListener('click', () => action(async () => {
    const result = await api(`/api/export?caseId=${model.caseId}&type=${$('#export-type').value}`);
    if (result.status !== 200) throw new Error(result.data.error);
    $('#draft').value = result.data.text;
    $('#download-text').disabled = false;
    $('#download-json').disabled = false;
    announce('Editable draft generated from selected evidence.');
  }));
  $('#download-text').addEventListener('click', () => download('text'));
  $('#download-json').addEventListener('click', () => download('json'));
}

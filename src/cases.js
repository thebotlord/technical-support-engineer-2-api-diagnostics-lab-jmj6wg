const transitions = {
  Open: ['Investigating'],
  Investigating: ['Escalated', 'Resolved'],
  Escalated: ['Investigating', 'Resolved'],
  Resolved: ['Investigating']
};

function updateCase(lab, id, input) {
  const item = lab.state.cases.find(entry => entry.id === id);
  if (!item) return { status: 404, data: { error: 'case_not_found' } };
  if (input.status && input.status !== item.status && !transitions[item.status].includes(input.status)) {
    return { status: 409, data: { error: 'invalid_transition' } };
  }
  if (input.priority && !['High', 'Medium', 'Low'].includes(input.priority)) return { status: 422, data: { error: 'invalid_priority' } };
  if (input.notes !== undefined && (typeof input.notes !== 'string' || input.notes.length > 5000)) return { status: 422, data: { error: 'invalid_notes' } };
  if (input.evidence && (!Array.isArray(input.evidence) || input.evidence.some(id => !lab.state.requests.some(request => request.id === id && request.caseId === item.id)))) {
    return { status: 422, data: { error: 'invalid_evidence' } };
  }
  for (const key of ['notes', 'priority', 'status', 'evidence']) {
    if (input[key] !== undefined) item[key] = input[key];
  }
  return { status: 200, data: item };
}

function exportCase(lab, id, type) {
  const item = lab.state.cases.find(entry => entry.id === id);
  if (!item) return { status: 404, data: { error: 'case_not_found' } };
  if (!['email', 'chat', 'phone', 'carrier', 'engineering'].includes(type)) return { status: 422, data: { error: 'invalid_export' } };
  const evidence = lab.state.requests.filter(request => item.evidence.includes(request.id));
  if (!evidence.length) return { status: 409, data: { error: 'evidence_required' } };
  const lines = evidence.map(request => {
    const message = lab.state.messages.find(entry => entry.id === request.messageId);
    return `${request.at} | ${request.id} | HTTP ${request.status} | ${request.messageId || 'No message'}\n${JSON.stringify(request.data)}\n${JSON.stringify(message?.events || [])}`;
  }).join('\n\n');
  const intros = {
    email: `Hello ${item.customer},\n\nWe investigated your reported messaging issue. The selected observations below distinguish API acceptance from confirmed delivery.`,
    chat: 'Thanks for your patience. Here is what we reproduced and verified in this local lab.',
    phone: 'Phone troubleshooting outline\n1. Confirm impact and affected route.\n2. Review credentials and response IDs.\n3. Distinguish acceptance from delivery.\n4. Agree next steps and update time.',
    carrier: 'Carrier escalation\nImpact: selected synthetic wholesale traffic only.\nRequest: review the simulated filtering event and compare the unaffected route. No real carrier was contacted.',
    engineering: 'Engineering report\nExpected: deterministic acceptance and a reconcilable outcome.\nReproduction: submit the recorded scenario and payload, inspect response, retry the same key, then advance delivery.\nActual observations:'
  };
  return { status: 200, data: { text: `PRACTICE PROJECT — LOCAL SIMULATION\n${type.toUpperCase()} | ${item.id}: ${item.title}\n\n${intros[type]}\n\nEvidence\n${lines}\n\nInvestigation notes\n${item.notes || 'No notes recorded.'}\n\nNext step: verify recovery with a controlled synthetic request and confirm delivery separately.` } };
}

module.exports = { updateCase, exportCase };

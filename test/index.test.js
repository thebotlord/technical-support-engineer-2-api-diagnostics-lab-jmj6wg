const test = require('node:test');
const assert = require('node:assert/strict');
const { diagnostics, requestLog } = require('../src/index');

test('diagnostics reports a healthy project', () => {
  assert.equal(diagnostics().status, 'ok');
  assert.equal(diagnostics().requests, requestLog.length);
});

const test = require('node:test');
const assert = require('node:assert');
const { newer } = require('../src/update');

test('сравнение версий', () => {
  assert.ok(newer('0.3.5', '0.3.4'));
  assert.ok(newer('v0.4.0', '0.3.9'));
  assert.ok(newer('1.0.0', '0.99.99'));
  assert.ok(!newer('0.3.4', '0.3.4'));
  assert.ok(!newer('0.3.3', '0.3.4'));
  assert.ok(newer('0.3.4', '0.3.4-beta.1'));
  assert.ok(!newer('0.3.4-beta.1', '0.3.4'));
  assert.ok(!newer('мусор', '0.3.4'));
});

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

test('где работает автообновление', () => {
  const { canSelfUpdate } = require('../src/update');
  const base = { packaged: true, portable: false, appImage: false };
  assert.ok(canSelfUpdate({ ...base, platform: 'win32' }));
  assert.ok(!canSelfUpdate({ ...base, platform: 'win32', portable: true }));
  assert.ok(canSelfUpdate({ ...base, platform: 'linux', appImage: true }));
  assert.ok(!canSelfUpdate({ ...base, platform: 'linux' })); // deb обновляется через менеджер пакетов
  assert.ok(canSelfUpdate({ ...base, platform: 'darwin' }));
  assert.ok(!canSelfUpdate({ ...base, platform: 'win32', packaged: false }));
});

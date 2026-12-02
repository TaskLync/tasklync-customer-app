import { test, describe } from 'node:test';
import assert from 'node:assert';
import { toDialableNumber } from '../../src/utils/phoneDial.ts';

describe('toDialableNumber: same destination, dialable format', () => {
  test('Pakistani formats', () => {
    assert.strictEqual(toDialableNumber('+92 300 1234567'), '+923001234567');
    assert.strictEqual(toDialableNumber('+92-300-1234567'), '+923001234567');
    assert.strictEqual(toDialableNumber('0300-1234567'), '03001234567');
    assert.strictEqual(toDialableNumber('03001234567'), '03001234567');
    assert.strictEqual(toDialableNumber('923001234567'), '+923001234567');
    assert.strictEqual(toDialableNumber('0092 300 1234567'), '+923001234567');
    assert.strictEqual(toDialableNumber('(042) 3576 1234'), '04235761234');
  });

  test('missing, masked or invalid numbers never open the dialer', () => {
    for (const bad of [null, undefined, '', '   ', '•••• ••••', '0300****567', '123', '+92', 'call me', '1234567890123456']) {
      assert.strictEqual(toDialableNumber(bad as any), null, String(bad));
    }
  });

  test('a stray + inside the number is dropped, only a leading one kept', () => {
    assert.strictEqual(toDialableNumber('+92300+1234567'), '+923001234567');
  });
});

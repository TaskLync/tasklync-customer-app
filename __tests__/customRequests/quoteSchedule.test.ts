import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  buildMonthGrid,
  formatPreferredTime,
  formatQuoteDate,
  isTimeInPast,
  maxQuoteDate,
  pktToday,
  to24hMinutes,
  validateQuoteSchedule,
} from '../../src/utils/quoteSchedule.ts';

// 2026-11-21 10:00 PKT == 05:00 UTC
const NOW = new Date('2026-11-21T05:00:00.000Z');
// 2026-11-21 02:00 PKT == 2026-11-20 21:00 UTC: the old toISOString() "today" said the 20th here.
const EARLY = new Date('2026-11-20T21:00:00.000Z');

describe('quote schedule: dates on the Pakistan calendar', () => {
  test('today is the PKT date, also between midnight and 5 AM', () => {
    assert.strictEqual(pktToday(NOW), '2026-11-21');
    assert.strictEqual(pktToday(EARLY), '2026-11-21');
  });

  test('month grid: Sunday-first lead cells, past days disabled, today marked', () => {
    const grid = buildMonthGrid(2026, 10, '2026-11-21'); // November 2026 starts on a Sunday
    assert.strictEqual(grid[0]?.day, 1);
    const cells = grid.filter((c) => c !== null);
    assert.strictEqual(cells.length, 30);
    assert.strictEqual(cells.find((c) => c!.day === 20)!.isPast, true);
    assert.strictEqual(cells.find((c) => c!.day === 21)!.isToday, true);
    assert.strictEqual(cells.find((c) => c!.day === 22)!.isPast, false);
    const dec = buildMonthGrid(2026, 11, '2026-11-21'); // December starts on a Tuesday
    assert.strictEqual(dec.slice(0, 2).every((c) => c === null), true);
  });

  test('2-month window', () => {
    assert.strictEqual(maxQuoteDate('2026-11-21'), '2027-01-21');
    assert.strictEqual(maxQuoteDate('2026-12-31'), '2027-02-28');
    const jan = buildMonthGrid(2027, 0, '2026-11-21');
    assert.strictEqual(jan.find((c) => c?.day === 22)!.isTooFar, true);
  });

  test('display date matches the submitted string, no timezone shift', () => {
    assert.strictEqual(formatQuoteDate('2026-11-27'), 'Fri, 27 Nov 2026');
  });
});

describe('quote schedule: exact preferred time', () => {
  test('format and 24h conversion', () => {
    assert.strictEqual(formatPreferredTime({ hour12: 9, minute: 30, period: 'AM' }), '9:30 AM');
    assert.strictEqual(formatPreferredTime({ hour12: 1, minute: 45, period: 'PM' }), '1:45 PM');
    assert.strictEqual(to24hMinutes({ hour12: 12, minute: 0, period: 'AM' }), 0);
    assert.strictEqual(to24hMinutes({ hour12: 12, minute: 15, period: 'PM' }), 12 * 60 + 15);
  });

  test('past or too-close times are refused only for today', () => {
    assert.strictEqual(isTimeInPast('2026-11-21', { hour12: 9, minute: 30, period: 'AM' }, NOW), true);
    assert.strictEqual(isTimeInPast('2026-11-21', { hour12: 10, minute: 15, period: 'AM' }, NOW), true); // < 30 min lead
    assert.strictEqual(isTimeInPast('2026-11-21', { hour12: 11, minute: 0, period: 'AM' }, NOW), false);
    assert.strictEqual(isTimeInPast('2026-11-22', { hour12: 6, minute: 0, period: 'AM' }, NOW), false);
  });

  test('submit validation', () => {
    assert.deepStrictEqual(validateQuoteSchedule(null, null, NOW)?.field, 'date');
    assert.deepStrictEqual(validateQuoteSchedule('2026-11-20', null, NOW)?.field, 'date');
    assert.deepStrictEqual(validateQuoteSchedule('2027-03-01', null, NOW)?.field, 'date');
    assert.deepStrictEqual(validateQuoteSchedule('2026-11-21', { hour12: 9, minute: 0, period: 'AM' }, NOW)?.field, 'time');
    assert.strictEqual(validateQuoteSchedule('2026-11-21', null, NOW), null); // time is optional
    assert.strictEqual(validateQuoteSchedule('2026-11-22', { hour12: 9, minute: 30, period: 'AM' }, NOW), null);
  });
});

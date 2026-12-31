import { describe, expect, it } from 'vitest';
import { dayAndMonth, longDate } from './format';

describe('dates', () => {
  // 1:30 in the morning on 1 January in Sri Lanka, still 31 December in UTC.
  const newYear = new Date('2026-12-31T20:00:00Z');

  it('uses the day in Sri Lanka', () => {
    expect(longDate('en', newYear)).toBe('1 January 2027');
    expect(dayAndMonth('en', newYear)).toEqual({ day: '1', month: 'Jan' });
  });

  it('uses calendar months in Sinhala, not the lunar months', () => {
    expect(longDate('si', newYear)).toBe('2027 ජනවාරි 1');
    expect(longDate('si', new Date('2026-12-09T06:00:00Z'))).toBe('2026 දෙසැම්බර් 9');
    expect(dayAndMonth('si', newYear)).toEqual({ day: '1', month: 'ජන' });
  });
});

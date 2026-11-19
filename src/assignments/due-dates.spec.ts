import { hasMinimumNotice } from './due-dates';

describe('hasMinimumNotice', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const hoursFromNow = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

  it('acepta un plazo vacío', () => {
    expect(hasMinimumNotice(null, now)).toBe(true);
  });

  it('acepta un plazo a 24 horas o más', () => {
    expect(hasMinimumNotice(hoursFromNow(24), now)).toBe(true);
    expect(hasMinimumNotice(hoursFromNow(72), now)).toBe(true);
  });

  it('rechaza un plazo a menos de 24 horas o ya vencido', () => {
    expect(hasMinimumNotice(hoursFromNow(23.9), now)).toBe(false);
    expect(hasMinimumNotice(hoursFromNow(-1), now)).toBe(false);
  });
});

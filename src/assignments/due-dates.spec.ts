import { compareDueDates, hasMinimumNotice, isPastDue, resolveEffectiveDueAt } from './due-dates';

describe('due-dates', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const hoursFromNow = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

  describe('hasMinimumNotice', () => {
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

  describe('resolveEffectiveDueAt', () => {
    const teamA = new Date('2027-09-15T12:00:00Z');
    const teamB = new Date('2027-10-19T12:00:00Z');

    it('usa el plazo más lejano entre los equipos', () => {
      expect(resolveEffectiveDueAt([teamA, teamB])).toEqual(teamB);
      expect(resolveEffectiveDueAt([teamB, teamA])).toEqual(teamB);
    });

    it('vuelve al plazo del equipo que queda si sale del otro', () => {
      expect(resolveEffectiveDueAt([teamA])).toEqual(teamA);
    });

    it('queda sin plazo si algún equipo no tiene plazo', () => {
      expect(resolveEffectiveDueAt([teamA, null])).toBeNull();
    });

    it('queda sin plazo si no hay equipos', () => {
      expect(resolveEffectiveDueAt([])).toBeNull();
    });
  });

  describe('isPastDue', () => {
    it('un plazo ya cumplido está vencido', () => {
      expect(isPastDue(hoursFromNow(-1), now)).toBe(true);
      expect(isPastDue(now, now)).toBe(true);
    });

    it('un plazo futuro o vacío no está vencido', () => {
      expect(isPastDue(hoursFromNow(1), now)).toBe(false);
      expect(isPastDue(null, now)).toBe(false);
    });
  });

  describe('compareDueDates', () => {
    it('ordena por fecha y deja al final los sin plazo', () => {
      const early = new Date('2026-11-01T00:00:00Z');
      const late = new Date('2026-12-01T00:00:00Z');

      expect([null, late, early].sort(compareDueDates)).toEqual([early, late, null]);
    });
  });
});

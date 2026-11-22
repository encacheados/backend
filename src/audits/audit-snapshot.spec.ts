import { buildTargetCounts } from './audit-snapshot';

describe('buildTargetCounts', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const pastDue = new Date('2026-11-15T12:00:00Z');
  const futureDue = new Date('2026-12-15T12:00:00Z');
  const completed = (completedAt: string) => ({
    status: 'completed' as const,
    completedAt: new Date(completedAt),
  });
  const pending = { status: 'pending' as const, completedAt: null };
  const inProgress = { status: 'in_progress' as const, completedAt: null };

  it('separa las completadas a tiempo de las tardías según el plazo del equipo', () => {
    const counts = buildTargetCounts(
      [completed('2026-11-10T12:00:00Z'), completed('2026-11-18T12:00:00Z'), pending, inProgress],
      pastDue,
      now,
    );

    expect(counts).toEqual({
      assigned: 4,
      completedOnTime: 1,
      completedLate: 1,
      overdueIncomplete: 2,
      inProgress: 0,
    });
  });

  it('deja en curso las incompletas si el plazo no ha vencido', () => {
    expect(buildTargetCounts([pending, inProgress], futureDue, now)).toMatchObject({
      overdueIncomplete: 0,
      inProgress: 2,
    });
  });

  it('sin plazo, toda completada es a tiempo y ninguna incompleta está vencida', () => {
    expect(buildTargetCounts([completed('2026-11-18T12:00:00Z'), pending], null, now)).toEqual({
      assigned: 2,
      completedOnTime: 1,
      completedLate: 0,
      overdueIncomplete: 0,
      inProgress: 1,
    });
  });

  it('sin asignaciones devuelve todo en cero', () => {
    expect(buildTargetCounts([], pastDue, now)).toEqual({
      assigned: 0,
      completedOnTime: 0,
      completedLate: 0,
      overdueIncomplete: 0,
      inProgress: 0,
    });
  });
});

import { buildSnapshot, buildTargetCounts, collectMemberIds } from './audit-snapshot';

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

describe('buildSnapshot', () => {
  const capturedAt = new Date('2026-11-20T12:00:00Z');
  const dueAt = new Date('2026-11-15T12:00:00Z');
  const north = { id: 'north', name: 'Norte', dueAt, memberIds: ['ana', 'beto'] };
  const south = { id: 'south', name: 'Sur', dueAt: null, memberIds: ['beto', 'caro', 'dani'] };
  const assignments = new Map([
    ['ana', { userId: 'ana', status: 'completed' as const, completedAt: new Date('2026-11-10T12:00:00Z') }],
    ['beto', { userId: 'beto', status: 'pending' as const, completedAt: null }],
    ['caro', { userId: 'caro', status: 'in_progress' as const, completedAt: null }],
  ]);

  it('cuenta una vez a quien está en varios equipos y omite a quien no tiene asignación', () => {
    const snapshot = buildSnapshot([north, south], assignments, capturedAt);

    expect(snapshot.capturedAt).toBe(capturedAt);
    expect(snapshot.uniqueMemberCount).toBe(3);
  });

  it('calcula los conteos de cada equipo con su propio plazo', () => {
    const [northSnapshot, southSnapshot] = buildSnapshot([north, south], assignments, capturedAt).teams;

    expect(northSnapshot).toEqual({
      team: north,
      counts: { assigned: 2, completedOnTime: 1, completedLate: 0, overdueIncomplete: 1, inProgress: 0 },
    });
    expect(southSnapshot.counts).toEqual({
      assigned: 2,
      completedOnTime: 0,
      completedLate: 0,
      overdueIncomplete: 0,
      inProgress: 2,
    });
  });
});

describe('collectMemberIds', () => {
  it('junta los miembros de todos los equipos sin repetir', () => {
    const teams = [
      { id: 'a', name: 'A', dueAt: null, memberIds: ['ana', 'beto'] },
      { id: 'b', name: 'B', dueAt: null, memberIds: ['beto', 'caro'] },
    ];

    expect(collectMemberIds(teams)).toEqual(['ana', 'beto', 'caro']);
  });
});

import { AssignmentStatus } from '../generated/prisma/client';
import { buildActiveMemberTeamWhere } from '../team-courses/team-access';
import { AssignmentFactsRow, buildAssignmentFactsSelect, toAssignmentFacts } from './assignment-facts';

describe('assignment-facts', () => {
  const team = (name: string) => ({ id: `team-${name}`, name });

  const buildRow = (
    teamCourses: AssignmentFactsRow['courseVersion']['teamCourses'],
  ): AssignmentFactsRow => ({
    id: 1n,
    status: AssignmentStatus.in_progress,
    startedAt: new Date('2026-11-01T12:00:00Z'),
    completedAt: null,
    _count: { attempts: 2, moduleProgress: 1 },
    courseVersion: {
      id: 'version-1',
      maxAttempts: 3,
      _count: { modules: 4 },
      course: { id: 'course-1', title: 'Seguridad' },
      teamCourses,
    },
  });

  describe('buildAssignmentFactsSelect', () => {
    it('trae solo los equipos activos del usuario sin filtrar la asignación', () => {
      const select = buildAssignmentFactsSelect('user-1');
      expect(select.courseVersion.select.teamCourses.where).toEqual({
        team: buildActiveMemberTeamWhere('user-1'),
      });
      expect(select).not.toHaveProperty('where');
    });
  });

  describe('toAssignmentFacts', () => {
    it('toma el plazo más tardío entre los equipos activos', () => {
      const row = buildRow([
        { dueAt: new Date('2026-11-25T12:00:00Z'), team: team('a') },
        { dueAt: new Date('2026-11-30T12:00:00Z'), team: team('b') },
      ]);
      expect(toAssignmentFacts(row)).toEqual({
        status: AssignmentStatus.in_progress,
        completedAt: null,
        dueAt: new Date('2026-11-30T12:00:00Z'),
        hasEnablingTeam: true,
        attemptsUsed: 2,
        maxAttempts: 3,
      });
    });

    it('deja sin plazo si algún equipo no tiene fecha límite', () => {
      const row = buildRow([
        { dueAt: new Date('2026-11-25T12:00:00Z'), team: team('a') },
        { dueAt: null, team: team('b') },
      ]);
      expect(toAssignmentFacts(row)).toMatchObject({ dueAt: null, hasEnablingTeam: true });
    });

    it('marca sin equipo y sin plazo una asignación revocada', () => {
      expect(toAssignmentFacts(buildRow([]))).toMatchObject({
        dueAt: null,
        hasEnablingTeam: false,
      });
    });
  });
});

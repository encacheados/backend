import { buildAssignableTeams } from './assignable-teams';
import { buildAssignmentKey } from './assignment-keys';
import { AssignableTeamsSource } from './assignment.types';

describe('buildAssignableTeams', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const inHours = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
  const course = { courseId: 'course-1', versionId: 'version-1' };
  const north = { id: 'team-north', name: 'Cuadrilla Norte', memberIds: ['ana', 'bea'] };
  const south = { id: 'team-south', name: 'Cuadrilla Sur', memberIds: ['ana'] };

  const build = (overrides: Partial<AssignableTeamsSource> = {}) =>
    buildAssignableTeams({
      courses: [course],
      teams: [north, south],
      teamCourses: [],
      assignedKeys: new Set(),
      now,
      ...overrides,
    });
  const teamCourse = (teamId: string, dueAt: Date | null) => ({
    teamId,
    courseVersionId: course.versionId,
    dueAt,
  });

  it('incluye los equipos que no tienen el curso', () => {
    expect(build()).toEqual({
      'course-1': [
        {
          teamId: 'team-north',
          name: 'Cuadrilla Norte',
          pendingMembersCount: 2,
          hasCourse: false,
          dueAt: null,
        },
        {
          teamId: 'team-south',
          name: 'Cuadrilla Sur',
          pendingMembersCount: 1,
          hasCourse: false,
          dueAt: null,
        },
      ],
    });
  });

  it('incluye un equipo sin el curso aunque todos lo tengan por otro equipo', () => {
    const result = build({
      teams: [south],
      assignedKeys: new Set([buildAssignmentKey('ana', 'course-1')]),
    });

    expect(result['course-1']).toEqual([
      expect.objectContaining({ teamId: 'team-south', pendingMembersCount: 0, hasCourse: false }),
    ]);
  });

  it('incluye un equipo con el curso si le falta algún miembro y su plazo alcanza', () => {
    const dueAt = inHours(48);
    const result = build({
      teams: [north],
      teamCourses: [teamCourse(north.id, dueAt)],
      assignedKeys: new Set([buildAssignmentKey('ana', 'course-1')]),
    });

    expect(result['course-1']).toEqual([
      {
        teamId: 'team-north',
        name: 'Cuadrilla Norte',
        pendingMembersCount: 1,
        hasCourse: true,
        dueAt,
      },
    ]);
  });

  it('excluye un equipo con el curso si no le falta nadie', () => {
    const result = build({
      teams: [south],
      teamCourses: [teamCourse(south.id, null)],
      assignedKeys: new Set([buildAssignmentKey('ana', 'course-1')]),
    });

    expect(result['course-1']).toEqual([]);
  });

  it('excluye un equipo con el curso si su plazo vence en menos de 24 horas', () => {
    const result = build({ teams: [north], teamCourses: [teamCourse(north.id, inHours(10))] });

    expect(result['course-1']).toEqual([]);
  });

  it('incluye un equipo con el curso sin plazo si le faltan miembros', () => {
    const result = build({ teams: [north], teamCourses: [teamCourse(north.id, null)] });

    expect(result['course-1']).toEqual([
      expect.objectContaining({ teamId: 'team-north', hasCourse: true, dueAt: null }),
    ]);
  });

  it('cuenta las asignaciones por curso, no por equipo', () => {
    const other = { courseId: 'course-2', versionId: 'version-2' };
    const result = build({
      courses: [course, other],
      teams: [south],
      teamCourses: [teamCourse(south.id, null)],
      assignedKeys: new Set([buildAssignmentKey('ana', 'course-2')]),
    });

    expect(result['course-1']).toEqual([expect.objectContaining({ pendingMembersCount: 1 })]);
    expect(result['course-2']).toEqual([expect.objectContaining({ pendingMembersCount: 0 })]);
  });

  it('entrega cada curso publicado como clave, aunque no tenga equipos asignables', () => {
    expect(build({ teams: [] })).toEqual({ 'course-1': [] });
  });
});

import { AssignmentStatus } from '../generated/prisma/client';
import {
  buildPersonDueAssignments,
  buildTeamDueAssignments,
  compliancePercentage,
} from './compliance';

describe('compliancePercentage', () => {
  const dueAt = new Date('2026-10-20T23:59:00Z');
  const onTime = {
    status: AssignmentStatus.completed,
    completedAt: new Date('2026-10-19T12:00:00Z'),
    dueAt,
  };
  const late = {
    status: AssignmentStatus.completed,
    completedAt: new Date('2026-10-21T12:00:00Z'),
    dueAt,
  };
  const unfinished = { status: AssignmentStatus.in_progress, completedAt: null, dueAt };
  const expired = { status: AssignmentStatus.expired, completedAt: null, dueAt };

  it('devuelve null si no hay asignaciones evaluables', () => {
    expect(compliancePercentage([])).toBeNull();
  });

  it('cuenta como cumplidas solo las completadas dentro del plazo', () => {
    expect(compliancePercentage([onTime, late, unfinished, expired])).toBe(25);
  });

  it('cuenta como cumplida una asignación completada justo en el plazo', () => {
    expect(
      compliancePercentage([{ status: AssignmentStatus.completed, completedAt: dueAt, dueAt }]),
    ).toBe(100);
  });

  it('cuenta como cumplida una asignación completada sin plazo', () => {
    expect(compliancePercentage([{ ...onTime, dueAt: null }])).toBe(100);
  });

  it('redondea el porcentaje al entero más cercano', () => {
    expect(compliancePercentage([onTime, onTime, late])).toBe(67);
  });
});

describe('buildTeamDueAssignments', () => {
  const dueAt = new Date('2026-10-20T23:59:00Z');
  const outcome = (userId: string, courseId = 'course-1') => ({
    userId,
    courseId,
    courseVersionId: `${courseId}-v1`,
    status: AssignmentStatus.completed,
    completedAt: new Date('2026-10-19T12:00:00Z'),
  });
  const teamCourse = (memberIds: string[], courseId = 'course-1') => ({
    courseId,
    courseVersionId: `${courseId}-v1`,
    dueAt,
    memberIds,
  });

  it('evalúa a cada miembro que tiene el curso contra el plazo del equipo', () => {
    expect(buildTeamDueAssignments([teamCourse(['ana', 'bea'])], [outcome('ana')])).toEqual([
      { status: 'completed', completedAt: outcome('ana').completedAt, dueAt },
    ]);
  });

  it('incluye a quien tiene el curso por otro equipo', () => {
    const fromOtherTeam = { ...outcome('ana'), courseVersionId: 'course-1-v0' };

    expect(buildTeamDueAssignments([teamCourse(['ana'])], [fromOtherTeam])).toHaveLength(1);
  });

  it('no mezcla las asignaciones de otros cursos', () => {
    const otherCourse = outcome('ana', 'course-2');

    expect(buildTeamDueAssignments([teamCourse(['ana'])], [otherCourse])).toEqual([]);
  });
});

describe('buildPersonDueAssignments', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const past = new Date('2026-11-10T12:00:00Z');
  const future = new Date('2026-12-10T12:00:00Z');
  const outcome = {
    userId: 'ana',
    courseId: 'course-1',
    courseVersionId: 'version-1',
    status: AssignmentStatus.in_progress,
    completedAt: null,
  };
  const teamCourse = (dueAt: Date | null, memberIds = ['ana']) => ({
    courseId: 'course-1',
    courseVersionId: 'version-1',
    dueAt,
    memberIds,
  });

  it('evalúa la asignación contra el plazo efectivo si ya venció', () => {
    expect(buildPersonDueAssignments([outcome], [teamCourse(past)], now)).toEqual([
      { status: 'in_progress', completedAt: null, dueAt: past },
    ]);
  });

  it('no la evalúa si otro equipo le da un plazo que aún no vence', () => {
    expect(
      buildPersonDueAssignments([outcome], [teamCourse(past), teamCourse(future)], now),
    ).toEqual([]);
  });

  it('no la evalúa si algún equipo no tiene plazo', () => {
    const teamCourses = [teamCourse(past), teamCourse(null)];

    expect(buildPersonDueAssignments([outcome], teamCourses, now)).toEqual([]);
  });

  it('no evalúa asignaciones sin un equipo activo con el curso', () => {
    expect(buildPersonDueAssignments([outcome], [teamCourse(past, ['bea'])], now)).toEqual([]);
  });
});

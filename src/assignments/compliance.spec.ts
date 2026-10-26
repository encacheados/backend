import { AssignmentStatus } from '../generated/prisma/client';
import { compliancePercentage } from './compliance';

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

  it('no cuenta como cumplida una asignación sin plazo', () => {
    expect(compliancePercentage([{ ...onTime, dueAt: null }])).toBe(0);
  });

  it('redondea el porcentaje al entero más cercano', () => {
    expect(compliancePercentage([onTime, onTime, late])).toBe(67);
  });
});

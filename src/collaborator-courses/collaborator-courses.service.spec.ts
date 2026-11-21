import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { CollaboratorCoursesService } from './collaborator-courses.service';

describe('CollaboratorCoursesService', () => {
  let service: CollaboratorCoursesService;
  const tenantPrisma = { courseAssignment: { findMany: jest.fn() } };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const north = { id: 'team-north', name: 'Cuadrilla Norte' };
  const south = { id: 'team-south', name: 'Cuadrilla Sur' };
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

  const row = (overrides: {
    title: string;
    status?: string;
    completedModules?: number;
    attempts?: number;
    maxAttempts?: number | null;
    teamCourses?: { dueAt: Date | null; team: { id: string; name: string } }[];
  }) => ({
    status: overrides.status ?? 'pending',
    _count: { moduleProgress: overrides.completedModules ?? 0, attempts: overrides.attempts ?? 0 },
    courseVersion: {
      maxAttempts: overrides.maxAttempts ?? null,
      _count: { modules: 4 },
      course: { id: `id-${overrides.title}`, title: overrides.title },
      teamCourses: overrides.teamCourses ?? [{ dueAt: inDays(10), team: north }],
    },
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [CollaboratorCoursesService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(CollaboratorCoursesService);
  });

  it('busca solo las asignaciones de cursos de sus equipos activos', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

    await service.listGroupedByStatus(userId);

    expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId,
          courseVersion: {
            teamCourses: { some: { team: { members: { some: { userId, leftAt: null } } } } },
          },
        },
      }),
    );
  });

  it('agrupa los cursos en completados, en curso y bloqueados', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      row({ title: 'Completado', status: 'completed', completedModules: 4 }),
      row({ title: 'Pendiente' }),
      row({ title: 'En curso', status: 'in_progress', completedModules: 1 }),
      row({ title: 'Vencido', teamCourses: [{ dueAt: inDays(-1), team: north }] }),
      row({ title: 'Sin intentos', status: 'in_progress', attempts: 2, maxAttempts: 2 }),
    ]);

    const groups = await service.listGroupedByStatus(userId);

    const titles = (list: { title: string }[]) => list.map(({ title }) => title).sort();
    expect(titles(groups.completed)).toEqual(['Completado']);
    expect(titles(groups.inProgress)).toEqual(['En curso', 'Pendiente']);
    expect(titles(groups.blocked)).toEqual(['Sin intentos', 'Vencido']);
  });

  it('entrega cada curso con su plazo efectivo, avance, motivo de bloqueo y equipos', async () => {
    const farther = inDays(20);
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      row({
        title: 'Inducción',
        status: 'in_progress',
        completedModules: 1,
        teamCourses: [
          { dueAt: inDays(-5), team: north },
          { dueAt: farther, team: south },
        ],
      }),
    ]);

    const { inProgress } = await service.listGroupedByStatus(userId);

    expect(inProgress).toEqual([
      {
        id: 'id-Inducción',
        title: 'Inducción',
        status: 'in_progress',
        dueAt: farther,
        progressPercentage: 25,
        blockedReason: null,
        teams: [north, south],
      },
    ]);
  });

  it('indica el motivo en los cursos bloqueados', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      row({ title: 'Vencido', teamCourses: [{ dueAt: inDays(-1), team: north }] }),
      row({ title: 'Sin intentos', status: 'in_progress', attempts: 3, maxAttempts: 3 }),
    ]);

    const { blocked } = await service.listGroupedByStatus(userId);

    expect(blocked.map(({ title, blockedReason }) => ({ title, blockedReason }))).toEqual([
      { title: 'Vencido', blockedReason: 'past_due' },
      { title: 'Sin intentos', blockedReason: 'attempts_exhausted' },
    ]);
  });

  it('devuelve los tres grupos vacíos si no tiene cursos', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

    await expect(service.listGroupedByStatus(userId)).resolves.toEqual({
      completed: [],
      inProgress: [],
      blocked: [],
    });
  });
});

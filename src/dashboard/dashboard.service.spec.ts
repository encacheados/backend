import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;
  const tenantPrisma = {
    $transaction: jest.fn(),
    course: { count: jest.fn() },
    courseAssignment: { findMany: jest.fn() },
  };

  const dueAt = new Date('2026-10-20T23:59:00Z');
  const onTime = { status: 'completed', completedAt: new Date('2026-10-19T12:00:00Z'), dueAt };
  const late = { status: 'completed', completedAt: new Date('2026-10-21T12:00:00Z'), dueAt };
  const unfinished = { status: 'in_progress', completedAt: null, dueAt };
  const expired = { status: 'expired', completedAt: null, dueAt };

  function mockAssignments(dueAssignments: object[]) {
    tenantPrisma.courseAssignment.findMany.mockImplementation((args: { distinct?: unknown }) =>
      Promise.resolve(args.distinct ? [{ userId: 'a' }, { userId: 'b' }] : dueAssignments),
    );
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
    tenantPrisma.course.count.mockResolvedValueOnce(4).mockResolvedValueOnce(2);
    mockAssignments([]);
    const moduleRef = await Test.createTestingModule({
      providers: [DashboardService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(DashboardService);
  });

  describe('getSummary', () => {
    it('cuenta cursos activos, en preparación y personas únicas con asignaciones', async () => {
      await expect(service.getSummary()).resolves.toMatchObject({
        activeCourses: 4,
        draftCourses: 2,
        enrolledPeople: 2,
      });
      expect(tenantPrisma.course.count).toHaveBeenCalledWith({
        where: { versions: { some: { status: 'published' } } },
      });
      expect(tenantPrisma.course.count).toHaveBeenCalledWith({
        where: { versions: { some: { status: 'draft' } } },
      });
      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith({
        distinct: ['userId'],
        select: { userId: true },
      });
    });

    it('evalúa el cumplimiento solo sobre asignaciones con plazo vencido', async () => {
      await service.getSummary();
      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { dueAt: { lt: expect.any(Date) } } }),
      );
    });

    it('ejecuta las consultas en una transacción RepeatableRead', async () => {
      await service.getSummary();
      expect(tenantPrisma.$transaction).toHaveBeenCalledWith(expect.any(Array), {
        isolationLevel: 'RepeatableRead',
      });
    });

    it('cuenta como cumplidas solo las completadas dentro del plazo', async () => {
      mockAssignments([onTime, late, unfinished, expired]);

      await expect(service.getSummary()).resolves.toMatchObject({ compliancePercentage: 25 });
    });

    it('redondea el porcentaje al entero más cercano', async () => {
      mockAssignments([onTime, onTime, late]);

      await expect(service.getSummary()).resolves.toMatchObject({ compliancePercentage: 67 });
    });

    it('cuenta como cumplida una asignación completada justo en el plazo', async () => {
      mockAssignments([{ status: 'completed', completedAt: dueAt, dueAt }]);

      await expect(service.getSummary()).resolves.toMatchObject({ compliancePercentage: 100 });
    });

    it('devuelve null si no hay asignaciones con plazo vencido', async () => {
      await expect(service.getSummary()).resolves.toMatchObject({ compliancePercentage: null });
    });
  });

  describe('getDeadlines', () => {
    const query = { from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z' };
    const induction = { id: 'course-1', title: 'Inducción' };
    const sales = { id: 'team-1', name: 'Ventas' };
    const assignment = (date: Date = dueAt, course = induction, team = sales) => ({
      dueAt: date,
      team,
      courseVersion: { course },
    });

    it('filtra por el rango con inicio incluido y fin excluido, sin las expiradas', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

      await expect(service.getDeadlines(query)).resolves.toEqual({ events: [] });
      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            dueAt: { gte: new Date(query.from), lt: new Date(query.to) },
            status: { not: 'expired' },
          },
        }),
      );
    });

    it('agrupa las asignaciones del mismo curso, equipo y plazo', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(), assignment()]);

      await expect(service.getDeadlines(query)).resolves.toEqual({
        events: [
          {
            id: Buffer.from(`course-1:team-1:${dueAt.toISOString()}`).toString('base64url'),
            courseId: 'course-1',
            courseName: 'Inducción',
            teamId: 'team-1',
            teamName: 'Ventas',
            dueAt,
            assignmentCount: 2,
          },
        ],
      });
    });

    it('separa los grupos por curso, por equipo y por plazo', async () => {
      const laterDue = new Date('2026-11-25T23:59:00Z');
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([
        assignment(),
        assignment(dueAt, { id: 'course-2', title: 'Datos' }),
        assignment(dueAt, induction, { id: 'team-2', name: 'Soporte' }),
        assignment(laterDue),
      ]);

      const { events } = await service.getDeadlines(query);

      expect(events).toHaveLength(4);
      expect(new Set(events.map(({ id }) => id)).size).toBe(4);
      expect(events.every(({ assignmentCount }) => assignmentCount === 1)).toBe(true);
    });

    it('mantiene el orden de la consulta', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([
        assignment(new Date('2026-11-02T00:00:00Z')),
        assignment(new Date('2026-11-03T00:00:00Z')),
      ]);

      const { events } = await service.getDeadlines(query);

      expect(events.map((event) => event.dueAt.toISOString())).toEqual([
        '2026-11-02T00:00:00.000Z',
        '2026-11-03T00:00:00.000Z',
      ]);
      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [
            { dueAt: 'asc' },
            { courseVersion: { course: { title: 'asc' } } },
            { team: { name: 'asc' } },
          ],
        }),
      );
    });

    it.each([
      ['posterior', '2026-12-02T00:00:00.000Z'],
      ['igual', query.to],
    ])('rechaza un from %s a to sin consultar', async (_case, from) => {
      await expect(service.getDeadlines({ ...query, from })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(tenantPrisma.courseAssignment.findMany).not.toHaveBeenCalled();
    });
  });
});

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
});

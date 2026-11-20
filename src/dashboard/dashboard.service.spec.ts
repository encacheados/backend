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
    teamCourse: { findMany: jest.fn() },
  };

  const dueAt = new Date('2026-10-20T23:59:00Z');
  const outcome = (userId: string, status: string, completedAt: Date | null) => ({
    userId,
    courseVersionId: 'version-1',
    status,
    completedAt,
    courseVersion: { courseId: 'course-1' },
  });
  const teamCourseRow = (memberIds: string[], date: Date | null = dueAt) => ({
    courseVersionId: 'version-1',
    dueAt: date,
    courseVersion: { courseId: 'course-1' },
    team: { members: memberIds.map((userId) => ({ userId })) },
  });

  function mockSummaryData(assignments: object[], teamCourses: object[]) {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue(assignments);
    tenantPrisma.teamCourse.findMany.mockResolvedValue(teamCourses);
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
    tenantPrisma.course.count.mockResolvedValueOnce(4).mockResolvedValueOnce(2);
    mockSummaryData([], []);
    const moduleRef = await Test.createTestingModule({
      providers: [DashboardService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(DashboardService);
  });

  describe('getSummary', () => {
    const onTime = new Date('2026-10-19T12:00:00Z');
    const late = new Date('2026-10-21T12:00:00Z');

    it('cuenta cursos activos, en preparación y personas únicas con asignaciones', async () => {
      mockSummaryData(
        [
          outcome('ana', 'pending', null),
          outcome('ana', 'completed', onTime),
          outcome('bea', 'pending', null),
        ],
        [],
      );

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
    });

    it('ejecuta las consultas en una transacción RepeatableRead', async () => {
      await service.getSummary();
      expect(tenantPrisma.$transaction).toHaveBeenCalledWith(expect.any(Array), {
        isolationLevel: 'RepeatableRead',
      });
    });

    it('evalúa a cada persona contra el plazo efectivo de sus equipos activos', async () => {
      mockSummaryData(
        [
          outcome('ana', 'completed', onTime),
          outcome('bea', 'completed', late),
          outcome('cata', 'in_progress', null),
          outcome('dani', 'in_progress', null),
        ],
        [teamCourseRow(['ana', 'bea', 'cata', 'dani'])],
      );

      await expect(service.getSummary()).resolves.toMatchObject({ compliancePercentage: 25 });
    });

    it('no evalúa a quien tiene un plazo efectivo que aún no vence', async () => {
      mockSummaryData(
        [outcome('ana', 'completed', onTime), outcome('bea', 'in_progress', null)],
        [teamCourseRow(['ana', 'bea']), teamCourseRow(['bea'], new Date(Date.now() + 86_400_000))],
      );

      await expect(service.getSummary()).resolves.toMatchObject({ compliancePercentage: 100 });
    });

    it('devuelve null si nadie tiene un plazo efectivo vencido', async () => {
      mockSummaryData([outcome('ana', 'pending', null)], [teamCourseRow(['ana'], null)]);

      await expect(service.getSummary()).resolves.toMatchObject({ compliancePercentage: null });
    });
  });

  describe('getDeadlines', () => {
    const query = { from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z' };
    const induction = { id: 'course-1', title: 'Inducción' };
    const teamCourse = (
      members: string[],
      date: Date = dueAt,
      course = induction,
      team = { id: 'team-1', name: 'Ventas' },
    ) => ({
      dueAt: date,
      team: { ...team, members: members.map((userId) => ({ userId })) },
      courseVersion: { course },
    });
    const assigned = (userId: string, courseId = induction.id) => ({
      userId,
      courseVersion: { courseId },
    });

    beforeEach(() => {
      tenantPrisma.teamCourse.findMany.mockResolvedValue([]);
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);
    });

    it('busca los cursos de equipo con plazo en el rango, sin incluir el fin', async () => {
      await expect(service.getDeadlines(query)).resolves.toEqual({ events: [] });
      expect(tenantPrisma.teamCourse.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { dueAt: { gte: new Date(query.from), lt: new Date(query.to) } },
        }),
      );
    });

    it('entrega un evento por curso de equipo con sus miembros que tienen el curso', async () => {
      tenantPrisma.teamCourse.findMany.mockResolvedValue([teamCourse(['ana', 'bea', 'cata'])]);
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([assigned('ana'), assigned('bea')]);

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

    it('busca las asignaciones de los miembros actuales para esos cursos', async () => {
      tenantPrisma.teamCourse.findMany.mockResolvedValue([teamCourse(['ana', 'bea'])]);

      await service.getDeadlines(query);

      expect(tenantPrisma.teamCourse.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            team: {
              select: {
                id: true,
                name: true,
                members: { where: { leftAt: null }, select: { userId: true } },
              },
            },
          }),
        }),
      );
      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: { in: ['ana', 'bea'] },
            courseVersion: { courseId: { in: ['course-1'] } },
          },
        }),
      );
    });

    it('cuenta las asignaciones por curso, no por equipo', async () => {
      const data = { id: 'course-2', title: 'Datos' };
      tenantPrisma.teamCourse.findMany.mockResolvedValue([
        teamCourse(['ana']),
        teamCourse(['ana'], dueAt, data),
      ]);
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([assigned('ana', 'course-2')]);

      const { events } = await service.getDeadlines(query);

      expect(events.map(({ courseId, assignmentCount }) => [courseId, assignmentCount])).toEqual([
        ['course-1', 0],
        ['course-2', 1],
      ]);
    });

    it('mantiene el orden por plazo, curso y equipo de la consulta', async () => {
      tenantPrisma.teamCourse.findMany.mockResolvedValue([
        teamCourse([], new Date('2026-11-02T00:00:00Z')),
        teamCourse([], new Date('2026-11-03T00:00:00Z')),
      ]);

      const { events } = await service.getDeadlines(query);

      expect(events.map((event) => event.dueAt.toISOString())).toEqual([
        '2026-11-02T00:00:00.000Z',
        '2026-11-03T00:00:00.000Z',
      ]);
      expect(tenantPrisma.teamCourse.findMany).toHaveBeenCalledWith(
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
      expect(tenantPrisma.teamCourse.findMany).not.toHaveBeenCalled();
    });
  });
});

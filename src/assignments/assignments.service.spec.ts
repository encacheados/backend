import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsService', () => {
  let service: AssignmentsService;
  const tx = {
    course: { findUnique: jest.fn() },
    team: { findUnique: jest.fn() },
    teamUser: { findMany: jest.fn() },
    teamCourse: { findUnique: jest.fn(), create: jest.fn() },
    courseAssignment: { findMany: jest.fn(), createMany: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const tenantPrisma = { $transaction: jest.fn() };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const courseVersionId = '8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d';

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [AssignmentsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(AssignmentsService);
  });

  describe('assignToTeam', () => {
    const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
    const teamId = '2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d';
    const otherUserId = '4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
    const dto = { courseId, teamId };
    const assign = (body: object = dto) => service.assignToTeam(workspaceId, adminId, body as never);
    const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);

    const expectNoWrites = () => {
      expect(tx.teamCourse.create).not.toHaveBeenCalled();
      expect(tx.courseAssignment.createMany).not.toHaveBeenCalled();
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    };

    beforeEach(() => {
      tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      );
      tx.course.findUnique.mockResolvedValue({
        title: 'Inducción',
        versions: [{ id: courseVersionId }],
      });
      tx.team.findUnique.mockResolvedValue({ name: 'Ventas' });
      tx.teamUser.findMany.mockResolvedValue([{ userId }, { userId: otherUserId }]);
      tx.teamCourse.findUnique.mockResolvedValue(null);
      tx.courseAssignment.findMany.mockResolvedValue([]);
      tx.courseAssignment.createMany.mockResolvedValue({ count: 2 });
    });

    it('busca solo la versión publicada del curso', async () => {
      await assign();

      expect(tx.course.findUnique).toHaveBeenCalledWith({
        where: { id: courseId },
        select: {
          title: true,
          versions: { where: { status: 'published' }, select: { id: true } },
        },
      });
    });

    it('considera solo a colaboradores activos que siguen en el equipo', async () => {
      await assign();

      expect(tx.teamUser.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            teamId,
            leftAt: null,
            membership: { status: 'active', role: 'collaborator' },
          },
        }),
      );
    });

    describe('equipo sin el curso', () => {
      it('registra el curso en el equipo con el plazo recibido', async () => {
        const due = inHours(48);

        await assign({ ...dto, dueAt: due.toISOString() });

        expect(tx.teamCourse.findUnique).toHaveBeenCalledWith({
          where: { teamId_courseVersionId: { teamId, courseVersionId } },
          select: { dueAt: true },
        });
        expect(tx.teamCourse.create).toHaveBeenCalledWith({
          data: { workspaceId, teamId, courseVersionId, assignedBy: adminId, dueAt: due },
        });
      });

      it('crea las asignaciones sobre la versión publicada e informa los conteos', async () => {
        await expect(assign()).resolves.toEqual({
          courseId,
          teamId,
          dueAt: null,
          createdAssignmentsCount: 2,
          skippedAssignmentsCount: 0,
        });
        expect(tx.courseAssignment.createMany).toHaveBeenCalledWith({
          data: [userId, otherUserId].map((id) => ({
            workspaceId,
            userId: id,
            courseVersionId,
            assignedBy: adminId,
          })),
          skipDuplicates: true,
        });
      });

      it('omite a quien ya tiene la versión por otro equipo, pero registra el curso igual', async () => {
        tx.courseAssignment.findMany.mockResolvedValue([{ userId }, { userId: otherUserId }]);
        tx.courseAssignment.createMany.mockResolvedValue({ count: 0 });

        await expect(assign()).resolves.toMatchObject({
          createdAssignmentsCount: 0,
          skippedAssignmentsCount: 2,
        });
        expect(tx.teamCourse.create).toHaveBeenCalled();
        expect(tx.auditEvent.create).toHaveBeenCalled();
      });
    });

    describe('equipo que ya tiene el curso', () => {
      it('asigna solo a los miembros que faltan con el plazo del equipo', async () => {
        const teamDue = inHours(72);
        tx.teamCourse.findUnique.mockResolvedValue({ dueAt: teamDue });
        tx.courseAssignment.findMany.mockResolvedValue([{ userId }]);
        tx.courseAssignment.createMany.mockResolvedValue({ count: 1 });

        await expect(assign({ ...dto, dueAt: inHours(200).toISOString() })).resolves.toMatchObject({
          dueAt: teamDue,
          createdAssignmentsCount: 1,
          skippedAssignmentsCount: 1,
        });
        expect(tx.teamCourse.create).not.toHaveBeenCalled();
        expect(tx.courseAssignment.createMany.mock.calls[0][0].data).toEqual([
          expect.objectContaining({ userId: otherUserId }),
        ]);
      });

      it('lee el curso del equipo antes que las asignaciones, para que una solicitud paralela termine en 409', async () => {
        await assign();

        expect(tx.teamCourse.findUnique.mock.invocationCallOrder[0]).toBeLessThan(
          tx.courseAssignment.findMany.mock.invocationCallOrder[0],
        );
      });

      it('responde 409 si no falta ningún miembro', async () => {
        tx.teamCourse.findUnique.mockResolvedValue({ dueAt: null });
        tx.courseAssignment.findMany.mockResolvedValue([{ userId }, { userId: otherUserId }]);

        await expect(assign()).rejects.toThrow(
          new ConflictException('El curso ya está asignado a todos los colaboradores del equipo'),
        );
        expectNoWrites();
      });

      it('responde 400 si el plazo del equipo vence en menos de 24 horas', async () => {
        tx.teamCourse.findUnique.mockResolvedValue({ dueAt: inHours(10) });
        tx.courseAssignment.findMany.mockResolvedValue([{ userId }]);

        await expect(assign()).rejects.toThrow(
          new BadRequestException('El plazo del equipo vence en menos de 24 horas'),
        );
        expectNoWrites();
      });

      it('no audita si otra solicitud ya creó las asignaciones', async () => {
        tx.teamCourse.findUnique.mockResolvedValue({ dueAt: null });
        tx.courseAssignment.findMany.mockResolvedValue([{ userId }]);
        tx.courseAssignment.createMany.mockResolvedValue({ count: 0 });

        await assign();

        expect(tx.auditEvent.create).not.toHaveBeenCalled();
      });
    });

    it('busca entre los miembros activos a quienes ya tienen el curso, en cualquier versión', async () => {
      await assign();

      expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: { in: [userId, otherUserId] }, courseVersion: { courseId } },
        }),
      );
    });

    it('cuenta como omitida una asignación creada por otra solicitud simultánea', async () => {
      tx.courseAssignment.createMany.mockResolvedValue({ count: 1 });

      await expect(assign()).resolves.toMatchObject({
        createdAssignmentsCount: 1,
        skippedAssignmentsCount: 1,
      });
    });

    it('responde 409 si otra solicitud registró el curso en el equipo al mismo tiempo', async () => {
      tx.teamCourse.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicado', { code: 'P2002', clientVersion: 'test' }),
      );

      await expect(assign()).rejects.toThrow(
        new ConflictException('Otra solicitud asignó el curso al equipo al mismo tiempo'),
      );
    });

    it('registra el evento de auditoría sobre el curso', async () => {
      await assign();

      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: {
          workspaceId,
          authorUserId: adminId,
          entityType: 'course',
          entityId: courseId,
          description: 'Curso "Inducción" asignado al equipo "Ventas" (2 miembros nuevos)',
        },
      });
    });

    it.each([
      ['pasado', '2020-01-01T00:00:00Z'],
      ['a menos de 24 horas', new Date(Date.now() + 3_600_000).toISOString()],
    ])('rechaza un plazo %s sin abrir la transacción', async (_case, dueAt) => {
      await expect(assign({ ...dto, dueAt })).rejects.toThrow(
        new BadRequestException('El plazo debe estar al menos 24 horas en el futuro'),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 404 si el curso no existe', async () => {
      tx.course.findUnique.mockResolvedValue(null);

      await expect(assign()).rejects.toBeInstanceOf(NotFoundException);
      expectNoWrites();
    });

    it('responde 409 si el curso no tiene versión publicada', async () => {
      tx.course.findUnique.mockResolvedValue({ title: 'Inducción', versions: [] });

      await expect(assign()).rejects.toBeInstanceOf(ConflictException);
      expectNoWrites();
    });

    it('responde 404 si el equipo no existe', async () => {
      tx.team.findUnique.mockResolvedValue(null);

      await expect(assign()).rejects.toBeInstanceOf(NotFoundException);
      expectNoWrites();
    });

    it('responde 400 si el equipo no tiene colaboradores activos', async () => {
      tx.teamUser.findMany.mockResolvedValue([]);

      await expect(assign()).rejects.toBeInstanceOf(BadRequestException);
      expectNoWrites();
    });
  });
});

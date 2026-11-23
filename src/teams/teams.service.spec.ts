import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { TeamsService } from './teams.service';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: 'test' });
}

describe('TeamsService', () => {
  let service: TeamsService;
  const tx = {
    userWorkspace: { findMany: jest.fn() },
    team: { create: jest.fn(), findUnique: jest.fn() },
    teamUser: { findMany: jest.fn(), createMany: jest.fn(), updateMany: jest.fn() },
    auditEvent: { create: jest.fn(), createMany: jest.fn() },
  };
  const tenantPrisma = {
    team: { findMany: jest.fn() },
    courseAssignment: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };

  const teamId = '2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const anaId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const beaId = '4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const memberIds = [anaId, beaId];
  const collaborators = [
    { userId: anaId, user: { email: 'ana@mail.cl' } },
    { userId: beaId, user: { email: 'bea@mail.cl' } },
  ];
  const team = { id: teamId, name: 'Ventas' };

  const dueAt = new Date('2026-10-20T23:59:00Z');

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    tx.userWorkspace.findMany.mockResolvedValue(collaborators);
    tx.team.create.mockResolvedValue(team);
    tx.team.findUnique.mockResolvedValue(team);
    tx.teamUser.findMany.mockResolvedValue([]);
    const moduleRef = await Test.createTestingModule({
      providers: [TeamsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(TeamsService);
  });

  describe('listTeams', () => {
    const teamRow = (members: object[]) => ({ ...team, members });
    const member = (id: string, name: string, status: string) => ({
      membership: { status, user: { id, name } },
    });

    it('devuelve cada equipo con sus miembros y el estado de cada uno', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([
        teamRow([member(anaId, 'Ana', 'active'), member(beaId, 'Bea', 'inactive')]),
      ]);

      await expect(service.listTeams({})).resolves.toEqual({
        teams: [
          {
            ...team,
            members: [
              { id: anaId, name: 'Ana', status: 'active' },
              { id: beaId, name: 'Bea', status: 'inactive' },
            ],
          },
        ],
      });
    });

    it('no expone la estructura anidada de Prisma en la respuesta', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([teamRow([member(anaId, 'Ana', 'active')])]);

      const { teams } = await service.listTeams({});

      expect(teams[0].members[0]).not.toHaveProperty('membership');
    });

    it('no filtra por estado si no viene en la query', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await service.listTeams({});

      const { select } = tenantPrisma.team.findMany.mock.calls[0][0];
      expect(select.members.where).toEqual({ leftAt: null, membership: { status: undefined } });
    });

    it.each(['active', 'inactive'] as const)('filtra los miembros por el estado %s', async (status) => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await service.listTeams({ status });

      const { select } = tenantPrisma.team.findMany.mock.calls[0][0];
      expect(select.members.where).toEqual({ leftAt: null, membership: { status } });
    });

    it('filtra los equipos con al menos un curso asignado si hasAssignments es true', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await service.listTeams({ hasAssignments: true });

      const { where } = tenantPrisma.team.findMany.mock.calls[0][0];
      expect(where).toEqual({ courses: { some: {} } });
    });

    it.each([undefined, false])('no filtra los equipos si hasAssignments es %s', async (hasAssignments) => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await service.listTeams({ hasAssignments });

      const { where } = tenantPrisma.team.findMany.mock.calls[0][0];
      expect(where).toBeUndefined();
    });

    it('excluye siempre a quienes ya salieron del equipo', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await service.listTeams({ status: 'inactive' });

      const { select } = tenantPrisma.team.findMany.mock.calls[0][0];
      expect(select.members.where.leftAt).toBeNull();
    });

    it('mantiene un equipo sin miembros que cumplan el filtro', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([teamRow([])]);

      await expect(service.listTeams({ status: 'inactive' })).resolves.toEqual({
        teams: [{ ...team, members: [] }],
      });
    });

    it('ordena los equipos y sus miembros por nombre', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await service.listTeams({});

      const { orderBy, select } = tenantPrisma.team.findMany.mock.calls[0][0];
      expect(orderBy).toEqual({ name: 'asc' });
      expect(select.members.orderBy).toEqual([
        { membership: { user: { name: 'asc' } } },
        { userId: 'asc' },
      ]);
    });

    it('devuelve una lista vacía si no hay equipos', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await expect(service.listTeams({})).resolves.toEqual({ teams: [] });
    });
  });

  describe('getCompliance', () => {
    const teamRow = (id: string, name: string, memberIds: string[], courseIds: string[]) => ({
      id,
      name,
      members: memberIds.map((userId) => ({ userId })),
      courses: courseIds.map((courseId) => ({
        dueAt,
        courseVersionId: `${courseId}-v1`,
        courseVersion: { courseId },
      })),
    });
    const outcome = (userId: string, completedAt: Date | null, courseId = 'course-1') => ({
      userId,
      courseVersionId: `${courseId}-v1`,
      status: completedAt ? 'completed' : 'in_progress',
      completedAt,
      courseVersion: { courseId },
    });
    const onTime = new Date('2026-10-19T12:00:00Z');
    const late = new Date('2026-10-21T12:00:00Z');

    beforeEach(() => {
      tenantPrisma.team.findMany.mockResolvedValue([]);
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);
    });

    it('evalúa a los miembros de cada equipo contra el plazo de sus cursos vencidos', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([
        teamRow('team-sales', 'Ventas', ['ana', 'bea', 'cata', 'dani'], ['course-1']),
        teamRow('team-people', 'Personas', ['ana', 'eli'], ['course-1']),
      ]);
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([
        outcome('ana', onTime),
        outcome('bea', onTime),
        outcome('cata', onTime),
        outcome('dani', late),
        outcome('eli', null),
      ]);

      await expect(service.getCompliance()).resolves.toEqual([
        { teamId: 'team-sales', teamName: 'Ventas', compliancePercentage: 75 },
        { teamId: 'team-people', teamName: 'Personas', compliancePercentage: 50 },
      ]);
    });

    it('trae los cursos vencidos y los miembros actuales de cada equipo', async () => {
      const before = Date.now();

      await service.getCompliance();

      const { select } = tenantPrisma.team.findMany.mock.calls[0][0];
      expect(select.members).toEqual({ where: { leftAt: null }, select: { userId: true } });
      expect(select.courses.where.dueAt.lt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('busca las asignaciones de esos miembros para esos cursos', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([
        teamRow('team-sales', 'Ventas', ['ana', 'bea'], ['course-1']),
      ]);

      await service.getCompliance();

      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: { in: ['ana', 'bea'] },
            courseVersion: { courseId: { in: ['course-1'] } },
          },
        }),
      );
    });

    it('devuelve null para un equipo sin cursos vencidos', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([
        teamRow('team-admin', 'Administración', ['ana'], []),
      ]);

      await expect(service.getCompliance()).resolves.toEqual([
        { teamId: 'team-admin', teamName: 'Administración', compliancePercentage: null },
      ]);
    });

    it('devuelve una lista vacía si el workspace no tiene equipos', async () => {
      await expect(service.getCompliance()).resolves.toEqual([]);
    });
  });

  describe('createTeam', () => {
    it('crea el equipo con sus miembros y devuelve sus ids', async () => {
      await expect(
        service.createTeam(workspaceId, adminId, 'Ventas', memberIds),
      ).resolves.toEqual({ ...team, members: memberIds });
      expect(tx.team.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { name: 'Ventas', workspaceId } }),
      );
      expect(tx.teamUser.createMany).toHaveBeenCalledWith({
        data: memberIds.map((userId) => ({ teamId, userId, workspaceId })),
      });
    });

    it('exige que los miembros sean colaboradores activos del workspace', async () => {
      await service.createTeam(workspaceId, adminId, 'Ventas', memberIds);
      expect(tx.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: { in: memberIds }, status: 'active', role: 'collaborator' },
        }),
      );
    });

    it('ignora los ids repetidos', async () => {
      await expect(
        service.createTeam(workspaceId, adminId, 'Ventas', [...memberIds, anaId]),
      ).resolves.toMatchObject({ members: memberIds });
      expect(tx.teamUser.createMany).toHaveBeenCalledWith({
        data: memberIds.map((userId) => ({ teamId, userId, workspaceId })),
      });
    });

    it('registra la creación del equipo con el administrador como autor', async () => {
      await service.createTeam(workspaceId, adminId, 'Ventas', memberIds);
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          workspaceId,
          authorUserId: adminId,
          entityType: 'team',
          entityId: teamId,
        }),
      });
    });

    it('registra la asignación de cada miembro al equipo', async () => {
      await service.createTeam(workspaceId, adminId, 'Ventas', memberIds);
      expect(tx.auditEvent.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            workspaceId,
            authorUserId: adminId,
            entityType: 'user',
            entityId: anaId,
            description: 'Usuario ana@mail.cl agregado al equipo "Ventas"',
          }),
          expect.objectContaining({
            entityId: beaId,
            description: 'Usuario bea@mail.cl agregado al equipo "Ventas"',
          }),
        ],
      });
    });

    it('responde 400 si algún miembro no es colaborador activo', async () => {
      tx.userWorkspace.findMany.mockResolvedValue([collaborators[0]]);

      await expect(service.createTeam(workspaceId, adminId, 'Ventas', memberIds)).rejects.toThrow(
        new BadRequestException('Todos los miembros deben ser colaboradores activos del workspace'),
      );
      expect(tx.team.create).not.toHaveBeenCalled();
    });

    it('responde 409 si ya existe un equipo con ese nombre en el workspace', async () => {
      tx.team.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.createTeam(workspaceId, adminId, 'Ventas', memberIds)).rejects.toThrow(
        new ConflictException('Ya existe un equipo con ese nombre en el workspace'),
      );
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });

    it('propaga los demás errores sin traducirlos', async () => {
      const error = prismaError('P2003');
      tx.teamUser.createMany.mockRejectedValue(error);

      await expect(service.createTeam(workspaceId, adminId, 'Ventas', memberIds)).rejects.toBe(
        error,
      );
    });
  });

  describe('assignMembers', () => {
    it('agrega a quienes nunca estuvieron en el equipo', async () => {
      await service.assignMembers(workspaceId, adminId, teamId, memberIds);
      expect(tx.teamUser.createMany).toHaveBeenCalledWith({
        data: memberIds.map((userId) => ({ teamId, userId, workspaceId })),
      });
      expect(tx.auditEvent.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            entityType: 'user',
            entityId: anaId,
            description: 'Usuario ana@mail.cl agregado al equipo "Ventas"',
          }),
          expect.objectContaining({ entityId: beaId }),
        ],
      });
    });

    it('no modifica ni registra a quienes ya son miembros activos', async () => {
      tx.teamUser.findMany.mockResolvedValue([{ userId: anaId, leftAt: null }]);

      await service.assignMembers(workspaceId, adminId, teamId, memberIds);
      expect(tx.teamUser.createMany).toHaveBeenCalledWith({
        data: [{ teamId, userId: beaId, workspaceId }],
      });
      expect(tx.auditEvent.createMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({ entityId: beaId })],
      });
    });

    it('reincorpora con una membresía nueva a quienes habían salido del equipo', async () => {
      tx.userWorkspace.findMany.mockResolvedValue([collaborators[0]]);
      tx.teamUser.findMany.mockResolvedValue([
        { userId: anaId, leftAt: new Date('2026-06-01T00:00:00Z') },
      ]);

      await service.assignMembers(workspaceId, adminId, teamId, [anaId]);
      expect(tx.teamUser.createMany).toHaveBeenCalledWith({
        data: [{ teamId, userId: anaId, workspaceId }],
      });
      expect(tx.auditEvent.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            entityId: anaId,
            description: 'Usuario ana@mail.cl reincorporado al equipo "Ventas"',
          }),
        ],
      });
    });

    it('trata como activo a quien salió y ya volvió al equipo', async () => {
      tx.userWorkspace.findMany.mockResolvedValue([collaborators[0]]);
      tx.teamUser.findMany.mockResolvedValue([
        { userId: anaId, leftAt: new Date('2026-06-01T00:00:00Z') },
        { userId: anaId, leftAt: null },
      ]);

      await service.assignMembers(workspaceId, adminId, teamId, [anaId]);
      expect(tx.teamUser.createMany).not.toHaveBeenCalled();
      expect(tx.auditEvent.createMany).not.toHaveBeenCalled();
    });

    it('no escribe nada si todos ya son miembros activos', async () => {
      tx.teamUser.findMany.mockResolvedValue(
        memberIds.map((userId) => ({ userId, leftAt: null })),
      );

      await expect(
        service.assignMembers(workspaceId, adminId, teamId, memberIds),
      ).resolves.toBeUndefined();
      expect(tx.teamUser.createMany).not.toHaveBeenCalled();
      expect(tx.auditEvent.createMany).not.toHaveBeenCalled();
    });

    it('busca las membresías del equipo para los usuarios pedidos', async () => {
      await service.assignMembers(workspaceId, adminId, teamId, [...memberIds, anaId]);
      expect(tx.teamUser.findMany).toHaveBeenCalledWith({
        where: { teamId, userId: { in: memberIds } },
        select: { userId: true, leftAt: true },
      });
    });

    it('responde 404 si el equipo no existe en el workspace', async () => {
      tx.team.findUnique.mockResolvedValue(null);

      await expect(
        service.assignMembers(workspaceId, adminId, teamId, memberIds),
      ).rejects.toThrow(new NotFoundException(`No existe un equipo con id ${teamId}`));
      expect(tx.userWorkspace.findMany).not.toHaveBeenCalled();
    });

    it('responde 400 si algún miembro no es colaborador activo', async () => {
      tx.userWorkspace.findMany.mockResolvedValue([collaborators[1]]);

      await expect(
        service.assignMembers(workspaceId, adminId, teamId, memberIds),
      ).rejects.toThrow(
        new BadRequestException('Todos los miembros deben ser colaboradores activos del workspace'),
      );
      expect(tx.teamUser.createMany).not.toHaveBeenCalled();
    });

    it('responde 409 si otra asignación simultánea agregó al mismo miembro', async () => {
      tx.teamUser.createMany.mockRejectedValue(prismaError('P2002'));

      await expect(
        service.assignMembers(workspaceId, adminId, teamId, memberIds),
      ).rejects.toThrow(
        new ConflictException('Otro cambio simultáneo agregó a uno de los miembros al equipo'),
      );
    });

    it('propaga los demás errores sin traducirlos', async () => {
      const error = prismaError('P2003');
      tx.auditEvent.createMany.mockRejectedValue(error);

      await expect(
        service.assignMembers(workspaceId, adminId, teamId, memberIds),
      ).rejects.toBe(error);
    });
  });

  describe('removeMembers', () => {
    const remove = (membersIds: string[] = memberIds) =>
      service.removeMembers(workspaceId, adminId, { teamId, membersIds });
    const activeMember = (userId: string, email: string) => ({
      userId,
      membership: { user: { email } },
    });

    beforeEach(() => {
      tx.teamUser.findMany.mockResolvedValue([
        activeMember(anaId, 'ana@mail.cl'),
        activeMember(beaId, 'bea@mail.cl'),
      ]);
    });

    it('marca la salida solo de las membresías activas de los usuarios pedidos', async () => {
      await remove();

      expect(tx.teamUser.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { teamId, userId: { in: memberIds }, leftAt: null } }),
      );
      expect(tx.teamUser.updateMany).toHaveBeenCalledWith({
        where: { teamId, userId: { in: memberIds }, leftAt: null },
        data: { leftAt: expect.any(Date) },
      });
    });

    it('registra la salida de cada miembro retirado', async () => {
      await remove();

      expect(tx.auditEvent.createMany).toHaveBeenCalledWith({
        data: [
          {
            workspaceId,
            authorUserId: adminId,
            entityType: 'user',
            entityId: anaId,
            description: 'Usuario ana@mail.cl retirado del equipo "Ventas"',
          },
          expect.objectContaining({ entityId: beaId }),
        ],
      });
    });

    it('ignora los ids repetidos', async () => {
      await remove([anaId, anaId]);

      expect(tx.teamUser.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: { in: [anaId] } }) }),
      );
    });

    it('no escribe nada si nadie de la lista es miembro activo', async () => {
      tx.teamUser.findMany.mockResolvedValue([]);

      await remove();

      expect(tx.teamUser.updateMany).not.toHaveBeenCalled();
      expect(tx.auditEvent.createMany).not.toHaveBeenCalled();
    });

    it('responde 404 si el equipo no existe en el workspace', async () => {
      tx.team.findUnique.mockResolvedValue(null);

      await expect(remove()).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.teamUser.updateMany).not.toHaveBeenCalled();
    });
  });
});

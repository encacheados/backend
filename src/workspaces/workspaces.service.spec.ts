import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { UsersService } from '../users/users.service';
import { WorkspacesService } from './workspaces.service';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: 'test' });
}

describe('WorkspacesService', () => {
  let service: WorkspacesService;
  const tx = {
    userWorkspace: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    course: { findMany: jest.fn(), updateMany: jest.fn() },
    auditEvent: { create: jest.fn(), createMany: jest.fn() },
  };
  const prisma = { userWorkspace: { findMany: jest.fn() }, workspace: { findUnique: jest.fn() } };
  const tenantPrisma = {
    $transaction: jest.fn(),
    userWorkspace: { findMany: jest.fn(), count: jest.fn() },
  };
  const usersService = { findByRut: jest.fn() };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const user = { id: userId, name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' };
  const dto = { rut: '12345678-5', role: 'collaborator' as const };
  const membershipKey = { userId_workspaceId: { userId, workspaceId } };

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    usersService.findByRut.mockResolvedValue(user);
    const moduleRef = await Test.createTestingModule({
      providers: [
        WorkspacesService,
        { provide: PrismaService, useValue: prisma },
        { provide: TENANT_PRISMA, useValue: tenantPrisma },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();
    service = moduleRef.get(WorkspacesService);
  });

  describe('getContext', () => {
    it('devuelve el usuario actual y el nombre del workspace', async () => {
      prisma.workspace.findUnique.mockResolvedValue({ name: 'Ventas' });

      await expect(service.getContext(user, workspaceId)).resolves.toEqual({
        user: { id: userId, name: 'Ana' },
        workspace: { id: workspaceId, name: 'Ventas' },
      });
      expect(prisma.workspace.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: workspaceId } }),
      );
    });

    it('no expone datos del usuario más allá de su id y nombre', async () => {
      prisma.workspace.findUnique.mockResolvedValue({ name: 'Ventas' });

      const context = await service.getContext(user, workspaceId);
      expect(context.user).not.toHaveProperty('email');
      expect(context.user).not.toHaveProperty('rut');
    });

    it('responde 404 si el workspace no existe', async () => {
      prisma.workspace.findUnique.mockResolvedValue(null);

      await expect(service.getContext(user, workspaceId)).rejects.toThrow(
        new NotFoundException('No hay un workspace con el id otorgado'),
      );
    });
  });

  describe('listForUser', () => {
    it('devuelve los workspaces activos del usuario con su rol, miembros y compañía', async () => {
      const createdAt = new Date('2026-10-01T12:00:00Z');
      prisma.userWorkspace.findMany.mockResolvedValue([
        {
          role: 'admin',
          workspace: {
            id: workspaceId,
            name: 'Ventas',
            createdAt,
            organization: { name: 'Constructora Andes' },
            _count: { members: 12 },
          },
        },
      ]);

      await expect(service.listForUser(userId)).resolves.toEqual([
        {
          id: workspaceId,
          name: 'Ventas',
          role: 'admin',
          members: 12,
          companyName: 'Constructora Andes',
          createdAt: '2026-10-01',
        },
      ]);
      expect(prisma.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId, status: 'active' } }),
      );
    });

    it('devuelve la fecha de creación como día en UTC', async () => {
      prisma.userWorkspace.findMany.mockResolvedValue([
        {
          role: 'admin',
          workspace: {
            id: workspaceId,
            name: 'Ventas',
            createdAt: new Date('2026-10-01T23:30:00-03:00'),
            organization: { name: 'Constructora Andes' },
            _count: { members: 1 },
          },
        },
      ]);

      await expect(service.listForUser(userId)).resolves.toMatchObject([
        { createdAt: '2026-10-02' },
      ]);
    });

    it('cuenta solo los miembros activos de cada workspace', async () => {
      prisma.userWorkspace.findMany.mockResolvedValue([]);

      await service.listForUser(userId);
      const { select } = prisma.userWorkspace.findMany.mock.calls[0][0];
      expect(select.workspace.select._count).toEqual({
        select: { members: { where: { status: 'active' } } },
      });
    });

    it('ordena los workspaces por nombre', async () => {
      prisma.userWorkspace.findMany.mockResolvedValue([]);

      await service.listForUser(userId);
      expect(prisma.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { workspace: { name: 'asc' } } }),
      );
    });

    it('no expone la estructura anidada de Prisma en la respuesta', async () => {
      prisma.userWorkspace.findMany.mockResolvedValue([
        {
          role: 'collaborator',
          workspace: {
            id: workspaceId,
            name: 'Ventas',
            createdAt: new Date(),
            organization: { name: 'Constructora Andes' },
            _count: { members: 3 },
          },
        },
      ]);

      const [workspace] = await service.listForUser(userId);
      expect(workspace).not.toHaveProperty('workspace');
      expect(workspace).not.toHaveProperty('organization');
      expect(workspace).not.toHaveProperty('_count');
    });

    it('devuelve una lista vacía si el usuario no tiene workspaces', async () => {
      prisma.userWorkspace.findMany.mockResolvedValue([]);

      await expect(service.listForUser(userId)).resolves.toEqual([]);
    });
  });

  describe('listMembers', () => {
    const query = { skip: 0, take: 20 };

    beforeEach(() => {
      tenantPrisma.userWorkspace.findMany.mockReturnValue('findMany');
      tenantPrisma.userWorkspace.count.mockReturnValue('count');
      tenantPrisma.$transaction.mockResolvedValue([
        [{ role: 'instructor', status: 'active', user }],
        1,
      ]);
    });

    it('devuelve cada miembro con su rol y estado junto al total', async () => {
      await expect(service.listMembers(query)).resolves.toEqual({
        members: [{ ...user, role: 'instructor', status: 'active' }],
        total: 1,
      });
    });

    it('distingue a los miembros activos e inactivos si no se filtra por estado', async () => {
      const inactiveUser = { ...user, id: adminId, name: 'Berta' };
      tenantPrisma.$transaction.mockResolvedValue([
        [
          { role: 'collaborator', status: 'active', user },
          { role: 'instructor', status: 'inactive', user: inactiveUser },
        ],
        2,
      ]);

      await expect(service.listMembers(query)).resolves.toEqual({
        members: [
          { ...user, role: 'collaborator', status: 'active' },
          { ...inactiveUser, role: 'instructor', status: 'inactive' },
        ],
        total: 2,
      });
    });

    it('selecciona el estado de la membresía', async () => {
      await service.listMembers(query);

      const { select } = tenantPrisma.userWorkspace.findMany.mock.calls[0][0];
      expect(select.status).toBe(true);
    });

    it('no expone la estructura anidada de Prisma en la respuesta', async () => {
      const { members } = await service.listMembers(query);

      expect(members[0]).not.toHaveProperty('user');
    });

    it('consulta la página y el total en una misma transacción', async () => {
      await service.listMembers(query);

      expect(tenantPrisma.$transaction).toHaveBeenCalledWith(['findMany', 'count']);
    });

    it('no filtra por estado ni por rol si no vienen en la query', async () => {
      await service.listMembers(query);

      const where = { status: undefined, role: undefined };
      expect(tenantPrisma.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );
      expect(tenantPrisma.userWorkspace.count).toHaveBeenCalledWith({ where });
    });

    it('aplica el filtro de rol a la página y al total', async () => {
      await service.listMembers({ ...query, role: 'instructor' });

      const where = { status: undefined, role: 'instructor' };
      expect(tenantPrisma.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );
      expect(tenantPrisma.userWorkspace.count).toHaveBeenCalledWith({ where });
    });

    it.each(['active', 'inactive'] as const)(
      'aplica el estado %s a la página y al total',
      async (status) => {
        await service.listMembers({ ...query, status });

        const where = { status, role: undefined };
        expect(tenantPrisma.userWorkspace.findMany).toHaveBeenCalledWith(
          expect.objectContaining({ where }),
        );
        expect(tenantPrisma.userWorkspace.count).toHaveBeenCalledWith({ where });
      },
    );

    it('filtra a los miembros que están hoy en un equipo con cursos asignados en la página y el total si hasAssignments es true', async () => {
      await service.listMembers({ ...query, hasAssignments: true });

      const where = {
        status: undefined,
        role: undefined,
        teamMemberships: { some: { leftAt: null, team: { courses: { some: {} } } } },
      };
      expect(tenantPrisma.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );
      expect(tenantPrisma.userWorkspace.count).toHaveBeenCalledWith({ where });
    });

    it('no filtra por asignaciones si hasAssignments es false', async () => {
      await service.listMembers({ ...query, hasAssignments: false });

      const where = { status: undefined, role: undefined };
      expect(tenantPrisma.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );
      expect(tenantPrisma.userWorkspace.count).toHaveBeenCalledWith({ where });
    });

    it('combina los filtros de estado y rol', async () => {
      await service.listMembers({ ...query, status: 'inactive', role: 'instructor' });

      const where = { status: 'inactive', role: 'instructor' };
      expect(tenantPrisma.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );
      expect(tenantPrisma.userWorkspace.count).toHaveBeenCalledWith({ where });
    });

    it('devuelve una lista vacía con total 0 si ningún miembro tiene ese estado', async () => {
      tenantPrisma.$transaction.mockResolvedValue([[], 0]);

      await expect(service.listMembers({ ...query, status: 'inactive' })).resolves.toEqual({
        members: [],
        total: 0,
      });
    });

    it('pagina con skip y take en un orden estable por nombre e id', async () => {
      await service.listMembers({ skip: 40, take: 10 });

      expect(tenantPrisma.userWorkspace.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 40,
          take: 10,
          orderBy: [{ user: { name: 'asc' } }, { userId: 'asc' }],
        }),
      );
    });

    it('no selecciona el hash de la contraseña', async () => {
      await service.listMembers(query);

      const { select } = tenantPrisma.userWorkspace.findMany.mock.calls[0][0];
      expect(select.user.select).not.toHaveProperty('passHash');
    });

    it('devuelve una lista vacía con total 0 si no hay miembros', async () => {
      tenantPrisma.$transaction.mockResolvedValue([[], 0]);

      await expect(service.listMembers(query)).resolves.toEqual({ members: [], total: 0 });
    });
  });

  describe('deactivateMember', () => {
    beforeEach(() => {
      tx.course.findMany.mockResolvedValue([]);
    });

    it('desactiva la membresía activa y registra cuándo', async () => {
      tx.userWorkspace.updateMany.mockResolvedValue({ count: 1 });

      await expect(service.deactivateMember(workspaceId, adminId, userId)).resolves.toBeUndefined();
      expect(tx.userWorkspace.updateMany).toHaveBeenCalledWith({
        where: { userId, status: 'active' },
        data: { status: 'inactive', deactivatedAt: expect.any(Date) },
      });
    });

    it('registra un evento de auditoría con el admin como autor', async () => {
      tx.userWorkspace.updateMany.mockResolvedValue({ count: 1 });

      await service.deactivateMember(workspaceId, adminId, userId);
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          workspaceId,
          authorUserId: adminId,
          entityType: 'user',
          entityId: userId,
        }),
      });
    });

    it('quita a la persona como instructor de sus cursos y registra cada uno', async () => {
      tx.userWorkspace.updateMany.mockResolvedValue({ count: 1 });
      tx.course.findMany.mockResolvedValue([
        { id: 'curso-1', title: 'Inducción' },
        { id: 'curso-2', title: 'Seguridad' },
      ]);

      await service.deactivateMember(workspaceId, adminId, userId);
      expect(tx.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { instructorId: userId } }),
      );
      expect(tx.course.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['curso-1', 'curso-2'] }, instructorId: userId },
        data: { instructorId: null },
      });
      expect(tx.auditEvent.createMany).toHaveBeenCalledWith({
        data: ['curso-1', 'curso-2'].map((entityId) =>
          expect.objectContaining({ entityType: 'course', entityId, authorUserId: adminId }),
        ),
      });
    });

    it('no toca los cursos si la persona no es instructor de ninguno', async () => {
      tx.userWorkspace.updateMany.mockResolvedValue({ count: 1 });

      await service.deactivateMember(workspaceId, adminId, userId);
      expect(tx.course.updateMany).not.toHaveBeenCalled();
      expect(tx.auditEvent.createMany).not.toHaveBeenCalled();
    });

    it('no cambia nada si la membresía ya estaba inactiva', async () => {
      tx.userWorkspace.updateMany.mockResolvedValue({ count: 0 });
      tx.userWorkspace.findUnique.mockResolvedValue({ status: 'inactive' });

      await expect(service.deactivateMember(workspaceId, adminId, userId)).resolves.toBeUndefined();
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
      expect(tx.course.findMany).not.toHaveBeenCalled();
    });

    it('responde 404 si la persona no es miembro del workspace', async () => {
      tx.userWorkspace.updateMany.mockResolvedValue({ count: 0 });
      tx.userWorkspace.findUnique.mockResolvedValue(null);

      await expect(service.deactivateMember(workspaceId, adminId, userId)).rejects.toThrow(
        new NotFoundException('El usuario no es miembro del workspace'),
      );
      expect(tx.userWorkspace.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: membershipKey }),
      );
    });

    it('responde 400 sin tocar la base si el admin intenta desactivarse a sí mismo', async () => {
      await expect(service.deactivateMember(workspaceId, adminId, adminId)).rejects.toThrow(
        new BadRequestException('No puedes desactivar tu propia membresía'),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('lookupUserByRut', () => {
    it('devuelve el usuario con ese rut', async () => {
      await expect(service.lookupUserByRut(user.rut)).resolves.toEqual(user);
      expect(usersService.findByRut).toHaveBeenCalledWith(user.rut);
    });

    it('responde 404 si no hay una cuenta con ese rut', async () => {
      usersService.findByRut.mockResolvedValue(null);

      await expect(service.lookupUserByRut(user.rut)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('addMember', () => {
    it('busca al usuario por rut dentro de la transacción', async () => {
      tx.userWorkspace.findUnique.mockResolvedValue(null);

      await expect(service.addMember(workspaceId, adminId, dto)).resolves.toEqual(user);
      expect(usersService.findByRut).toHaveBeenCalledWith(dto.rut, tx);
    });

    it('responde 404 sin crear la membresía si no hay un usuario con ese rut', async () => {
      usersService.findByRut.mockResolvedValue(null);

      await expect(service.addMember(workspaceId, adminId, dto)).rejects.toThrow(
        new NotFoundException('No existe un usuario con ese rut'),
      );
      expect(tx.userWorkspace.create).not.toHaveBeenCalled();
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });

    it('crea la membresía con el rol pedido si el usuario no era miembro', async () => {
      tx.userWorkspace.findUnique.mockResolvedValue(null);

      await service.addMember(workspaceId, adminId, { ...dto, role: 'instructor' });
      expect(tx.userWorkspace.create).toHaveBeenCalledWith({
        data: { userId, workspaceId, role: 'instructor' },
      });
      expect(tx.userWorkspace.update).not.toHaveBeenCalled();
    });

    it('reactiva la membresía si el usuario estaba inactivo', async () => {
      tx.userWorkspace.findUnique.mockResolvedValue({ status: 'inactive' });

      await expect(service.addMember(workspaceId, adminId, dto)).resolves.toEqual(user);
      expect(tx.userWorkspace.update).toHaveBeenCalledWith({
        where: membershipKey,
        data: { role: 'collaborator', status: 'active', deactivatedAt: null },
      });
      expect(tx.userWorkspace.create).not.toHaveBeenCalled();
    });

    it('responde 409 si el usuario ya es miembro activo', async () => {
      tx.userWorkspace.findUnique.mockResolvedValue({ status: 'active' });

      await expect(service.addMember(workspaceId, adminId, dto)).rejects.toThrow(
        new ConflictException('El usuario ya es miembro del workspace'),
      );
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });

    it('registra un evento de auditoría con quien invita como autor', async () => {
      tx.userWorkspace.findUnique.mockResolvedValue(null);

      await service.addMember(workspaceId, adminId, dto);
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          workspaceId,
          authorUserId: adminId,
          entityType: 'user',
          entityId: userId,
        }),
      });
    });

    it('responde 409 si otra invitación simultánea creó la membresía', async () => {
      tenantPrisma.$transaction.mockRejectedValue(prismaError('P2002'));

      await expect(service.addMember(workspaceId, adminId, dto)).rejects.toThrow(
        new ConflictException('El usuario ya es miembro del workspace'),
      );
    });

    it('propaga los errores de la búsqueda sin crear la membresía', async () => {
      const error = new Error('conexión caída');
      usersService.findByRut.mockRejectedValue(error);

      await expect(service.addMember(workspaceId, adminId, dto)).rejects.toBe(error);
      expect(tx.userWorkspace.create).not.toHaveBeenCalled();
    });
  });
});

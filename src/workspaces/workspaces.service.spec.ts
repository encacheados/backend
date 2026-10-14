import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { WorkspacesService } from './workspaces.service';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: 'test' });
}

describe('WorkspacesService', () => {
  let service: WorkspacesService;
  const tx = {
    userWorkspace: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const prisma = {
    userWorkspace: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  };
  const usersService = { findOrCreate: jest.fn() };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const user = { id: userId, name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' };
  const userData = { name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5', password: 'secreto123' };
  const dto = { ...userData, role: 'collaborator' as const };
  const membershipKey = { userId_workspaceId: { userId, workspaceId } };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    usersService.findOrCreate.mockResolvedValue(user);
    const moduleRef = await Test.createTestingModule({
      providers: [
        WorkspacesService,
        { provide: PrismaService, useValue: prisma },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();
    service = moduleRef.get(WorkspacesService);
  });

  describe('isActiveAdmin', () => {
    it('es verdadero para un administrador activo', async () => {
      prisma.userWorkspace.findUnique.mockResolvedValue({ role: 'admin', status: 'active' });

      await expect(service.isActiveAdmin(adminId, workspaceId)).resolves.toBe(true);
      expect(prisma.userWorkspace.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId_workspaceId: { userId: adminId, workspaceId } } }),
      );
    });

    it('es falso para un administrador inactivo', async () => {
      prisma.userWorkspace.findUnique.mockResolvedValue({ role: 'admin', status: 'inactive' });

      await expect(service.isActiveAdmin(adminId, workspaceId)).resolves.toBe(false);
    });

    it('es falso para un instructor o colaborador', async () => {
      prisma.userWorkspace.findUnique.mockResolvedValue({ role: 'instructor', status: 'active' });

      await expect(service.isActiveAdmin(adminId, workspaceId)).resolves.toBe(false);
    });

    it('es falso si no es miembro o el workspace no existe', async () => {
      prisma.userWorkspace.findUnique.mockResolvedValue(null);

      await expect(service.isActiveAdmin(adminId, workspaceId)).resolves.toBe(false);
    });
  });

  describe('addMember', () => {
    it('busca o crea al usuario dentro de la transacción sin pasarle el rol', async () => {
      tx.userWorkspace.findUnique.mockResolvedValue(null);

      await expect(service.addMember(workspaceId, adminId, dto)).resolves.toEqual(user);
      expect(usersService.findOrCreate).toHaveBeenCalledWith(userData, tx);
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
      prisma.$transaction.mockRejectedValue(prismaError('P2002'));

      await expect(service.addMember(workspaceId, adminId, dto)).rejects.toThrow(
        new ConflictException('El usuario ya es miembro del workspace'),
      );
    });

    it('propaga los errores del usuario sin crear la membresía', async () => {
      const error = new ConflictException('El rut no coincide');
      usersService.findOrCreate.mockRejectedValue(error);

      await expect(service.addMember(workspaceId, adminId, dto)).rejects.toBe(error);
      expect(tx.userWorkspace.create).not.toHaveBeenCalled();
    });
  });
});

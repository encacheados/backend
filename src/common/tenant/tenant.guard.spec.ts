import { BadRequestException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { IS_PUBLIC_KEY } from '../../auth/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { SKIP_TENANT_KEY } from './skip-tenant.decorator';
import { TenantStore, runWithTenantStore } from './tenant-context';
import { TenantGuard } from './tenant.guard';

describe('TenantGuard', () => {
  let guard: TenantGuard;
  const reflector = { getAllAndOverride: jest.fn() };
  const prisma = { userWorkspace: { findUnique: jest.fn() } };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const otherWorkspaceId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';

  function contextFor(params: object = {}): ExecutionContext {
    const request = { params, user: { id: userId } };
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  function activate(store: TenantStore, params?: object): Promise<boolean> {
    return runWithTenantStore(store, () => guard.canActivate(contextFor(params)));
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        TenantGuard,
        { provide: Reflector, useValue: reflector },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    guard = moduleRef.get(TenantGuard);
  });

  it.each([IS_PUBLIC_KEY, SKIP_TENANT_KEY])('deja pasar las rutas marcadas con %s', async (key) => {
    reflector.getAllAndOverride.mockImplementation((metadataKey: string) => metadataKey === key);

    await expect(activate({})).resolves.toBe(true);
    expect(prisma.userWorkspace.findUnique).not.toHaveBeenCalled();
  });

  it('fija el workspace y el rol si el usuario es miembro activo', async () => {
    prisma.userWorkspace.findUnique.mockResolvedValue({ role: 'admin', status: 'active' });
    const store: TenantStore = { requestedWorkspaceId: workspaceId };

    await expect(activate(store)).resolves.toBe(true);
    expect(prisma.userWorkspace.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId_workspaceId: { userId, workspaceId } } }),
    );
    expect(store).toEqual({ requestedWorkspaceId: workspaceId, workspaceId, role: 'admin' });
  });

  it('usa el workspaceId de la ruta si no viene el header', async () => {
    prisma.userWorkspace.findUnique.mockResolvedValue({ role: 'collaborator', status: 'active' });
    const store: TenantStore = {};

    await expect(activate(store, { workspaceId })).resolves.toBe(true);
    expect(store.workspaceId).toBe(workspaceId);
  });

  it('acepta header y ruta si coinciden', async () => {
    prisma.userWorkspace.findUnique.mockResolvedValue({ role: 'collaborator', status: 'active' });

    await expect(activate({ requestedWorkspaceId: workspaceId }, { workspaceId })).resolves.toBe(
      true,
    );
  });

  it('responde 400 si no viene el header ni el workspace en la ruta', async () => {
    await expect(activate({})).rejects.toThrow(
      new BadRequestException('Falta el header X-Workspace-Id'),
    );
  });

  it('responde 400 si el header y la ruta apuntan a workspaces distintos', async () => {
    await expect(
      activate({ requestedWorkspaceId: workspaceId }, { workspaceId: otherWorkspaceId }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userWorkspace.findUnique).not.toHaveBeenCalled();
  });

  it.each(['abc', [workspaceId]])(
    'responde 400 si el workspaceId de la ruta no es un UUID (%p)',
    async (param) => {
      await expect(activate({}, { workspaceId: param })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it.each([
    ['no es miembro', null],
    ['su membresía está inactiva', { role: 'admin', status: 'inactive' }],
  ])('responde 403 si el usuario %s', async (_case, membership) => {
    prisma.userWorkspace.findUnique.mockResolvedValue(membership);
    const store: TenantStore = { requestedWorkspaceId: workspaceId };

    await expect(activate(store)).rejects.toBeInstanceOf(ForbiddenException);
    expect(store.workspaceId).toBeUndefined();
  });

  it('falla si el middleware no abrió el contexto', async () => {
    await expect(guard.canActivate(contextFor())).rejects.toThrow('TenantMiddleware');
  });
});

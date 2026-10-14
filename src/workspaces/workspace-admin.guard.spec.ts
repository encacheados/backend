import { BadRequestException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspacesService } from './workspaces.service';

describe('WorkspaceAdminGuard', () => {
  let guard: WorkspaceAdminGuard;
  const workspacesService = { isActiveAdmin: jest.fn() };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

  function contextFor(params: object): ExecutionContext {
    const request = { params, user: { id: userId } };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [WorkspaceAdminGuard, { provide: WorkspacesService, useValue: workspacesService }],
    }).compile();
    guard = moduleRef.get(WorkspaceAdminGuard);
  });

  it('deja pasar a un administrador activo del workspace', async () => {
    workspacesService.isActiveAdmin.mockResolvedValue(true);

    await expect(guard.canActivate(contextFor({ workspaceId }))).resolves.toBe(true);
    expect(workspacesService.isActiveAdmin).toHaveBeenCalledWith(userId, workspaceId);
  });

  it('responde 403 si el usuario no es administrador activo del workspace', async () => {
    workspacesService.isActiveAdmin.mockResolvedValue(false);

    await expect(guard.canActivate(contextFor({ workspaceId }))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('responde 400 si el workspaceId no es un UUID', async () => {
    await expect(guard.canActivate(contextFor({ workspaceId: 'abc' }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(workspacesService.isActiveAdmin).not.toHaveBeenCalled();
  });
});

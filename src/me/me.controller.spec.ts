import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { SKIP_TENANT_KEY } from '../common/tenant/skip-tenant.decorator';
import { MeController } from './me.controller';
import { WorkspacesService } from '../workspaces/workspaces.service';

describe('MeController', () => {
  let controller: MeController;
  const service = { listForUser: jest.fn() };

  const user = {
    id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70',
    name: 'Ana',
    email: 'ana@mail.cl',
    rut: '12345678-5',
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [MeController],
      providers: [{ provide: WorkspacesService, useValue: service }],
    }).compile();
    controller = moduleRef.get(MeController);
  });

  it('lista los workspaces del usuario autenticado', async () => {
    const workspaces = [{ id: 'ws-1', name: 'Ventas', role: 'admin' }];
    service.listForUser.mockResolvedValue(workspaces);

    await expect(controller.listWorkspaces(user)).resolves.toEqual(workspaces);
    expect(service.listForUser).toHaveBeenCalledWith(user.id);
  });

  it('no exige X-Workspace-Id', () => {
    expect(new Reflector().get(SKIP_TENANT_KEY, MeController)).toBe(true);
  });
});

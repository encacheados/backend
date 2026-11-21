import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';

describe('TeamsController', () => {
  let controller: TeamsController;
  const service = {
    listTeams: jest.fn(),
    createTeam: jest.fn(),
    assignMembers: jest.fn(),
    removeMembers: jest.fn(),
  };

  const teamId = '2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const memberIds = ['3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70'];
  const admin = { id: adminId, name: 'Admin', email: 'admin@trace.cl', rut: '11111111-1' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [TeamsController],
      providers: [{ provide: TeamsService, useValue: service }],
    })
      .overrideGuard(WorkspaceAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(TeamsController);
  });

  it('lista los equipos delegando en el servicio con la query recibida', async () => {
    const query = { status: 'active' as const };
    const list = {
      teams: [
        { id: teamId, name: 'Ventas', members: [{ id: memberIds[0], name: 'Ana', status: 'active' }] },
      ],
    };
    service.listTeams.mockResolvedValue(list);

    await expect(controller.list(query)).resolves.toEqual(list);
    expect(service.listTeams).toHaveBeenCalledWith(query);
  });

  it('crea un equipo delegando en el servicio con el administrador como autor', async () => {
    const team = { id: teamId, name: 'Ventas', members: memberIds };
    service.createTeam.mockResolvedValue(team);

    await expect(
      controller.create(workspaceId, admin, { name: 'Ventas', membersIds: memberIds }),
    ).resolves.toEqual(team);
    expect(service.createTeam).toHaveBeenCalledWith(workspaceId, adminId, 'Ventas', memberIds);
  });

  it('asigna miembros delegando en el servicio con el equipo del body', async () => {
    service.assignMembers.mockResolvedValue(undefined);

    await expect(
      controller.assignMembers(workspaceId, admin, { teamId, membersIds: memberIds }),
    ).resolves.toBeUndefined();
    expect(service.assignMembers).toHaveBeenCalledWith(workspaceId, adminId, teamId, memberIds);
  });

  it('retira miembros delegando en el servicio con el administrador como autor', async () => {
    const dto = { teamId, membersIds: memberIds };
    service.removeMembers.mockResolvedValue(undefined);

    await expect(controller.removeMembers(workspaceId, admin, dto)).resolves.toBeUndefined();
    expect(service.removeMembers).toHaveBeenCalledWith(workspaceId, adminId, dto);
  });

  it('exige ser administrador en todas las rutas del controlador', () => {
    expect(new Reflector().get('__guards__', TeamsController)).toEqual([WorkspaceAdminGuard]);
  });
});

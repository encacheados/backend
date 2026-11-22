import { Test } from '@nestjs/testing';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';

describe('WorkspacesController', () => {
  let controller: WorkspacesController;
  const service = {
    addMember: jest.fn(),
    listMembers: jest.fn(),
    lookupUserByRut: jest.fn(),
    deactivateMember: jest.fn(),
    getContext: jest.fn(),
  };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const user = { id: userId, name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' };
  const admin = { id: adminId, name: 'Admin', email: 'admin@trace.cl', rut: '11111111-1' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [WorkspacesController],
      providers: [{ provide: WorkspacesService, useValue: service }],
    })
      .overrideGuard(WorkspaceAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(WorkspacesController);
  });

  it('agrega un miembro delegando en el servicio con el usuario que invita', async () => {
    const dto = { rut: '12345678-5', role: 'instructor' as const };
    service.addMember.mockResolvedValue(user);

    await expect(controller.addMember(workspaceId, admin, dto)).resolves.toEqual(user);
    expect(service.addMember).toHaveBeenCalledWith(workspaceId, adminId, dto);
  });

  it('lista los miembros delegando en el servicio con la query recibida', async () => {
    const query = { role: 'instructor' as const, status: 'inactive' as const, skip: 0, take: 20 };
    const list = { members: [{ ...user, role: 'instructor', status: 'inactive' }], total: 1 };
    service.listMembers.mockResolvedValue(list);

    await expect(controller.listMembers(query)).resolves.toEqual(list);
    expect(service.listMembers).toHaveBeenCalledWith(query);
  });

  it('busca un usuario delegando en el servicio con el rut de la query', async () => {
    service.lookupUserByRut.mockResolvedValue(user);

    await expect(controller.lookupMember({ rut: user.rut })).resolves.toEqual(user);
    expect(service.lookupUserByRut).toHaveBeenCalledWith(user.rut);
  });

  it('exige ser administrador para buscar un usuario por rut', () => {
    expect(
      Reflect.getMetadata('__guards__', WorkspacesController.prototype.lookupMember),
    ).toEqual([WorkspaceAdminGuard]);
  });

  it('desactiva un miembro delegando en el servicio con el admin como autor', async () => {
    service.deactivateMember.mockResolvedValue(undefined);

    await expect(controller.deactivateMember(workspaceId, admin, userId)).resolves.toBeUndefined();
    expect(service.deactivateMember).toHaveBeenCalledWith(workspaceId, adminId, userId);
  });

  it('exige ser administrador para desactivar un miembro', () => {
    expect(
      Reflect.getMetadata('__guards__', WorkspacesController.prototype.deactivateMember),
    ).toEqual([WorkspaceAdminGuard]);
  });

  it('exige ser administrador para listar los miembros', () => {
    const guards = Reflect.getMetadata('__guards__', WorkspacesController.prototype.listMembers);

    expect(guards).toEqual([WorkspaceAdminGuard]);
  });

  it('entrega el contexto delegando en el servicio con el usuario actual', async () => {
    const context = {
      user: { id: userId, name: user.name },
      workspace: { id: workspaceId, name: 'Ventas' },
    };
    service.getContext.mockResolvedValue(context);

    await expect(controller.getContext(workspaceId, user)).resolves.toEqual(context);
    expect(service.getContext).toHaveBeenCalledWith(user, workspaceId);
  });
});

import { Test } from '@nestjs/testing';
import { CoursesService } from '../courses/courses.service';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';

describe('WorkspacesController', () => {
  let controller: WorkspacesController;
  const service = { addMember: jest.fn(), getContext: jest.fn() };
  const coursesService = { create: jest.fn() };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const user = { id: userId, name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' };
  const admin = { id: adminId, name: 'Admin', email: 'admin@trace.cl', rut: '11111111-1' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [WorkspacesController],
      providers: [
        { provide: WorkspacesService, useValue: service },
        { provide: CoursesService, useValue: coursesService },
      ],
    })
      .overrideGuard(WorkspaceAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(WorkspacesController);
  });

  it('agrega un miembro delegando en el servicio con el usuario que invita', async () => {
    const dto = {
      name: 'Ana',
      email: 'ana@mail.cl',
      rut: '12345678-5',
      password: 'secreto123',
      role: 'instructor' as const,
    };
    service.addMember.mockResolvedValue(user);

    await expect(controller.addMember(workspaceId, admin, dto)).resolves.toEqual(user);
    expect(service.addMember).toHaveBeenCalledWith(workspaceId, adminId, dto);
  });

  it('crea un curso delegando en el servicio con el administrador como autor', async () => {
    const dto = { title: 'Inducción de seguridad' };
    const course = { title: dto.title };
    coursesService.create.mockResolvedValue(course);

    await expect(controller.createCourse(workspaceId, admin, dto)).resolves.toEqual(course);
    expect(coursesService.create).toHaveBeenCalledWith(workspaceId, adminId, dto);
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

  it('propaga los errores del servicio de cursos', async () => {
    const error = new Error('fallo al crear el curso');
    coursesService.create.mockRejectedValue(error);

    await expect(
      controller.createCourse(workspaceId, admin, { title: 'Inducción' }),
    ).rejects.toBe(error);
  });
});

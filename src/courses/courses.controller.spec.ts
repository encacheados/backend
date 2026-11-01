import { Test } from '@nestjs/testing';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

describe('CoursesController', () => {
  let controller: CoursesController;
  const service = { create: jest.fn() };

  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const admin = { id: adminId, name: 'Admin', email: 'admin@trace.cl', rut: '11111111-1' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [CoursesController],
      providers: [{ provide: CoursesService, useValue: service }],
    })
      .overrideGuard(WorkspaceAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(CoursesController);
  });

  it('crea un curso delegando en el servicio con el administrador como autor', async () => {
    const dto = { title: 'Inducción de seguridad', passingScore: 70, maxAttempts: 3 };
    const course = { id: '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b', title: dto.title };
    service.create.mockResolvedValue(course);

    await expect(controller.create(workspaceId, admin, dto)).resolves.toEqual(course);
    expect(service.create).toHaveBeenCalledWith(workspaceId, adminId, dto);
  });

  it('propaga los errores del servicio', async () => {
    const error = new Error('fallo al crear el curso');
    service.create.mockRejectedValue(error);

    await expect(
      controller.create(workspaceId, admin, { title: 'Inducción', passingScore: 70 }),
    ).rejects.toBe(error);
  });
});

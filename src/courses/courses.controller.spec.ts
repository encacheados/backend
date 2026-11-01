import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CourseEditorGuard } from './course-editor.guard';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

describe('CoursesController', () => {
  let controller: CoursesController;
  const service = { list: jest.fn(), create: jest.fn(), addInstructor: jest.fn() };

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
      .overrideGuard(CourseEditorGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(CoursesController);
  });

  it('lista los cursos delegando en el servicio con la query recibida', async () => {
    const query = { status: 'draft' as const, hasInstructor: true, skip: 0, take: 20 };
    const list = { courses: [], total: 0 };
    service.list.mockResolvedValue(list);

    await expect(controller.list(query)).resolves.toEqual(list);
    expect(service.list).toHaveBeenCalledWith(query);
  });

  it('exige ser administrador para listar los cursos', () => {
    expect(new Reflector().get('__guards__', CoursesController.prototype.list)).toEqual([
      WorkspaceAdminGuard,
    ]);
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

  describe('addInstructor', () => {
    const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
    const dto = { instructorRut: '12345678-5' };

    it('asigna el instructor delegando en el servicio con el curso de la ruta', async () => {
      const response = {
        courseId,
        instructor: { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Ana' },
      };
      service.addInstructor.mockResolvedValue(response);

      await expect(controller.addInstructor(workspaceId, admin, courseId, dto)).resolves.toEqual(
        response,
      );
      expect(service.addInstructor).toHaveBeenCalledWith(
        adminId,
        workspaceId,
        courseId,
        dto.instructorRut,
      );
    });

    it('propaga los errores del servicio', async () => {
      const error = new Error('fallo al asignar el instructor');
      service.addInstructor.mockRejectedValue(error);

      await expect(controller.addInstructor(workspaceId, admin, courseId, dto)).rejects.toBe(error);
    });

    it('exige ser administrador', () => {
      expect(
        new Reflector().get('__guards__', CoursesController.prototype.addInstructor),
      ).toEqual([WorkspaceAdminGuard]);
    });
  });
});

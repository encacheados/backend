import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { UserRole } from '../generated/prisma/client';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CourseEditorGuard } from './access/course-editor.guard';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

describe('CoursesController', () => {
  let controller: CoursesController;
  const service = {
    list: jest.fn(),
    create: jest.fn(),
    addInstructor: jest.fn(),
    removeInstructor: jest.fn(),
    getCourse: jest.fn(),
    getEvaluation: jest.fn(),
    updateCourse: jest.fn(),
    publish: jest.fn(),
  };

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

  describe('removeInstructor', () => {
    const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';

    it('quita el instructor delegando en el servicio con el admin como autor', async () => {
      service.removeInstructor.mockResolvedValue(undefined);

      await expect(
        controller.removeInstructor(workspaceId, admin, courseId),
      ).resolves.toBeUndefined();
      expect(service.removeInstructor).toHaveBeenCalledWith(adminId, workspaceId, courseId);
    });

    it('exige ser administrador', () => {
      expect(
        new Reflector().get('__guards__', CoursesController.prototype.removeInstructor),
      ).toEqual([WorkspaceAdminGuard]);
    });
  });

  describe('edición del curso', () => {
    const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
    const instructor = { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Pedro', email: 'pedro@trace.cl', rut: '22222222-2' };
    const guardsOf = (method: keyof CoursesController) =>
      Reflect.getMetadata(GUARDS_METADATA, CoursesController.prototype[method]);

    it('getCourse delega con el usuario y su rol', async () => {
      const detail = { id: courseId, name: 'Inducción' };
      service.getCourse.mockResolvedValue(detail);

      await expect(controller.getCourse(instructor, UserRole.instructor, courseId)).resolves.toBe(detail);
      expect(service.getCourse).toHaveBeenCalledWith(courseId, instructor.id, UserRole.instructor);
    });

    it('getEvaluation delega con el usuario y su rol', async () => {
      const evaluation = { courseId, maxAttempts: 3, passingScore: 70 };
      service.getEvaluation.mockResolvedValue(evaluation);

      await expect(
        controller.getEvaluation(instructor, UserRole.collaborator, courseId),
      ).resolves.toBe(evaluation);
      expect(service.getEvaluation).toHaveBeenCalledWith(courseId, instructor.id, UserRole.collaborator);
    });

    it('updateCourse delega con el workspace, el autor y el dto', async () => {
      const dto = { name: 'Nuevo nombre', passingScore: 40 };
      service.updateCourse.mockResolvedValue({ id: courseId });

      await controller.updateCourse(workspaceId, instructor, courseId, dto);

      expect(service.updateCourse).toHaveBeenCalledWith(workspaceId, instructor.id, courseId, dto);
    });

    it('publish delega con el workspace y el autor', async () => {
      const published = { id: courseId, status: 'published', publishedAt: new Date() };
      service.publish.mockResolvedValue(published);

      await expect(controller.publish(workspaceId, instructor, courseId)).resolves.toBe(published);
      expect(service.publish).toHaveBeenCalledWith(workspaceId, instructor.id, courseId);
    });

    it('las lecturas no tienen guard de rol', () => {
      expect(guardsOf('getCourse')).toBeUndefined();
      expect(guardsOf('getEvaluation')).toBeUndefined();
    });

    it('editar y publicar exigen ser el instructor asignado', () => {
      expect(guardsOf('updateCourse')).toEqual([CourseEditorGuard]);
      expect(guardsOf('publish')).toEqual([CourseEditorGuard]);
    });

    it('publish responde 200', () => {
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, CoursesController.prototype.publish)).toBe(200);
    });
  });
});

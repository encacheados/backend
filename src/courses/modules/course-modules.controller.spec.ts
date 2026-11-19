import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { UserRole } from '../../generated/prisma/client';
import { CourseEditorGuard } from '../access/course-editor.guard';
import { CourseModulesController } from './course-modules.controller';
import { CourseModulesService } from './course-modules.service';

describe('CourseModulesController', () => {
  let controller: CourseModulesController;
  const service = { list: jest.fn(), create: jest.fn(), rename: jest.fn(), remove: jest.fn() };

  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const moduleId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const user = { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Pedro', email: 'pedro@trace.cl', rut: '22222222-2' };
  const module = { id: moduleId, courseId, name: 'Introducción', position: 1, file: null };

  const guardsOf = (method: keyof CourseModulesController) =>
    Reflect.getMetadata(GUARDS_METADATA, CourseModulesController.prototype[method]);

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [CourseModulesController],
      providers: [{ provide: CourseModulesService, useValue: service }],
    })
      .overrideGuard(CourseEditorGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(CourseModulesController);
  });

  it('list delega con el usuario y su rol', async () => {
    service.list.mockResolvedValue([module]);

    await expect(controller.list(user, UserRole.collaborator, courseId)).resolves.toEqual([module]);
    expect(service.list).toHaveBeenCalledWith(courseId, user.id, UserRole.collaborator);
  });

  it('create delega con el workspace, el autor y el dto', async () => {
    service.create.mockResolvedValue(module);

    await expect(
      controller.create(workspaceId, user, courseId, { name: 'Introducción' }),
    ).resolves.toBe(module);
    expect(service.create).toHaveBeenCalledWith(workspaceId, user.id, courseId, {
      name: 'Introducción',
    });
  });

  it('rename delega con el módulo de la ruta', async () => {
    service.rename.mockResolvedValue(module);

    await controller.rename(workspaceId, user, courseId, moduleId, { name: 'Bienvenida' });

    expect(service.rename).toHaveBeenCalledWith(workspaceId, user.id, courseId, moduleId, {
      name: 'Bienvenida',
    });
  });

  it('remove delega con el módulo de la ruta', async () => {
    service.remove.mockResolvedValue(undefined);

    await expect(controller.remove(workspaceId, user, courseId, moduleId)).resolves.toBeUndefined();
    expect(service.remove).toHaveBeenCalledWith(workspaceId, user.id, courseId, moduleId);
  });

  it('propaga los errores del servicio', async () => {
    const error = new Error('fallo');
    service.create.mockRejectedValue(error);

    await expect(controller.create(workspaceId, user, courseId, { name: 'X' })).rejects.toBe(error);
  });

  it('list no tiene guard de rol; las escrituras exigen ser el instructor asignado', () => {
    expect(guardsOf('list')).toBeUndefined();
    for (const method of ['create', 'rename', 'remove'] as const) {
      expect(guardsOf(method)).toEqual([CourseEditorGuard]);
    }
  });

  it('remove responde 204', () => {
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, CourseModulesController.prototype.remove)).toBe(
      204,
    );
  });
});

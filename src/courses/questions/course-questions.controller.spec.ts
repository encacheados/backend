import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { UserRole } from '../../generated/prisma/client';
import { CourseEditorGuard } from '../access/course-editor.guard';
import { CourseQuestionsController } from './course-questions.controller';
import { CourseQuestionsService } from './course-questions.service';

describe('CourseQuestionsController', () => {
  let controller: CourseQuestionsController;
  const service = { list: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() };

  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const questionId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const user = { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Pedro', email: 'pedro@trace.cl', rut: '22222222-2' };
  const dto = {
    prompt: '¿Pregunta?',
    options: [
      { content: 'Sí', isCorrect: true },
      { content: 'No', isCorrect: false },
    ],
  };

  const guardsOf = (method: keyof CourseQuestionsController) =>
    Reflect.getMetadata(GUARDS_METADATA, CourseQuestionsController.prototype[method]);

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [CourseQuestionsController],
      providers: [{ provide: CourseQuestionsService, useValue: service }],
    })
      .overrideGuard(CourseEditorGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(CourseQuestionsController);
  });

  it('list delega con el usuario y su rol', async () => {
    service.list.mockResolvedValue([]);

    await expect(controller.list(user, UserRole.instructor, courseId)).resolves.toEqual([]);
    expect(service.list).toHaveBeenCalledWith(courseId, user.id, UserRole.instructor);
  });

  it('create delega con el workspace, el autor y el dto', async () => {
    const question = { id: questionId, courseId, prompt: dto.prompt, position: 1, options: [] };
    service.create.mockResolvedValue(question);

    await expect(controller.create(workspaceId, user, courseId, dto)).resolves.toBe(question);
    expect(service.create).toHaveBeenCalledWith(workspaceId, user.id, courseId, dto);
  });

  it('update delega con el workspace, el autor y el dto', async () => {
    const body = { questions: [{ id: questionId, ...dto }] };
    service.update.mockResolvedValue([]);

    await expect(controller.update(workspaceId, user, courseId, body)).resolves.toEqual([]);
    expect(service.update).toHaveBeenCalledWith(workspaceId, user.id, courseId, body);
  });

  it('remove delega con la pregunta de la ruta', async () => {
    service.remove.mockResolvedValue(undefined);

    await expect(
      controller.remove(workspaceId, user, courseId, questionId),
    ).resolves.toBeUndefined();
    expect(service.remove).toHaveBeenCalledWith(workspaceId, user.id, courseId, questionId);
  });

  it('propaga los errores del servicio', async () => {
    const error = new Error('fallo');
    service.remove.mockRejectedValue(error);

    await expect(controller.remove(workspaceId, user, courseId, questionId)).rejects.toBe(error);
  });

  it('list no tiene guard de rol; las escrituras exigen ser el instructor asignado', () => {
    expect(guardsOf('list')).toBeUndefined();
    expect(guardsOf('create')).toEqual([CourseEditorGuard]);
    expect(guardsOf('update')).toEqual([CourseEditorGuard]);
    expect(guardsOf('remove')).toEqual([CourseEditorGuard]);
  });

  it('remove responde 204', () => {
    expect(
      Reflect.getMetadata(HTTP_CODE_METADATA, CourseQuestionsController.prototype.remove),
    ).toBe(204);
  });
});

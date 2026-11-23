import { Test } from '@nestjs/testing';
import { UserRole } from '../../generated/prisma/client';
import { CourseAttemptsController } from './course-attempts.controller';
import { CourseAttemptsService } from './course-attempts.service';

describe('CourseAttemptsController', () => {
  let controller: CourseAttemptsController;
  const service = { submit: jest.fn() };

  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const user = { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Pedro', email: 'pedro@trace.cl', rut: '22222222-2' };
  const dto = {
    answers: [
      {
        questionId: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
        optionId: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
      },
    ],
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [CourseAttemptsController],
      providers: [{ provide: CourseAttemptsService, useValue: service }],
    }).compile();
    controller = moduleRef.get(CourseAttemptsController);
  });

  it('submit delega con el usuario, su rol y las respuestas', async () => {
    const attempt = { attemptNumber: 1, score: 100, passed: true, passingScore: 70, attemptsLeft: 2 };
    service.submit.mockResolvedValue(attempt);

    await expect(controller.submit(user, UserRole.collaborator, courseId, dto)).resolves.toBe(attempt);
    expect(service.submit).toHaveBeenCalledWith(user.id, UserRole.collaborator, courseId, dto);
  });

  it('propaga los errores del servicio', async () => {
    const error = new Error('fallo');
    service.submit.mockRejectedValue(error);

    await expect(controller.submit(user, UserRole.collaborator, courseId, dto)).rejects.toBe(error);
  });
});

import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { HttpStatus } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ProgressController } from './progress.controller';
import { ProgressService } from './progress.service';

describe('ProgressController', () => {
  let controller: ProgressController;
  const service = { findCurrentModule: jest.fn(), openModule: jest.fn(), completeModule: jest.fn() };

  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const moduleId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const user = { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Pedro', email: 'pedro@trace.cl', rut: '22222222-2' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [ProgressController],
      providers: [{ provide: ProgressService, useValue: service }],
    }).compile();
    controller = moduleRef.get(ProgressController);
  });

  it('currentModule delega con el usuario y el curso', async () => {
    const result = { currentModuleIndex: 1 };
    service.findCurrentModule.mockResolvedValue(result);

    await expect(controller.currentModule(user, courseId)).resolves.toBe(result);
    expect(service.findCurrentModule).toHaveBeenCalledWith(user.id, courseId);
  });

  it('open delega con el usuario, el curso y el módulo', async () => {
    service.openModule.mockResolvedValue(undefined);

    await expect(controller.open(user, courseId, moduleId)).resolves.toBeUndefined();
    expect(service.openModule).toHaveBeenCalledWith(user.id, courseId, moduleId);
  });

  it('open responde 204', () => {
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, ProgressController.prototype.open)).toBe(
      HttpStatus.NO_CONTENT,
    );
  });

  it('complete delega con el usuario, el curso y el módulo', async () => {
    const result = { progressPercentage: 50, courseCompleted: false };
    service.completeModule.mockResolvedValue(result);

    await expect(controller.complete(user, courseId, moduleId)).resolves.toBe(result);
    expect(service.completeModule).toHaveBeenCalledWith(user.id, courseId, moduleId);
  });

  it('complete responde 200', () => {
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, ProgressController.prototype.complete)).toBe(
      HttpStatus.OK,
    );
  });
});

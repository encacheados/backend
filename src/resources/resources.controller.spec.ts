import { Test } from '@nestjs/testing';
import { CourseEditorGuard } from '../courses/access/course-editor.guard';
import { ResourcesController } from './resources.controller';
import { ResourcesService } from './resources.service';

describe('ResourcesController', () => {
  let controller: ResourcesController;
  const service = { requestUpload: jest.fn(), confirmUpload: jest.fn() };

  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const moduleId = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
  const user = {
    id: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a',
    name: 'Instructora',
    email: 'instructora@trace.cl',
    rut: '11111111-1',
  };
  const dto = { fileName: 'Política.pdf', mimeType: 'application/pdf', sizeBytes: 2048 };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [ResourcesController],
      providers: [{ provide: ResourcesService, useValue: service }],
    })
      .overrideGuard(CourseEditorGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(ResourcesController);
  });

  it('pide la subida delegando en el servicio con el usuario como autor', async () => {
    const response = { upload: { url: 'https://storage.test/subida' } };
    service.requestUpload.mockResolvedValue(response);

    await expect(
      controller.requestUpload(workspaceId, user, courseId, moduleId, dto),
    ).resolves.toBe(response);
    expect(service.requestUpload).toHaveBeenCalledWith(
      { workspaceId, courseId, moduleId },
      user.id,
      dto,
    );
  });

  it('confirma la subida delegando en el servicio', async () => {
    const file = {
      name: 'Política.pdf',
      mimeType: 'application/pdf',
      size: 2048,
      url: 'u',
      previewUrl: 'p',
    };
    service.confirmUpload.mockResolvedValue(file);

    await expect(controller.confirmUpload(workspaceId, user, courseId, moduleId)).resolves.toBe(
      file,
    );
    expect(service.confirmUpload).toHaveBeenCalledWith(
      { workspaceId, courseId, moduleId },
      user.id,
    );
  });

  it('propaga los errores del servicio', async () => {
    const error = new Error('fallo');
    service.requestUpload.mockRejectedValue(error);
    service.confirmUpload.mockRejectedValue(error);

    await expect(
      controller.requestUpload(workspaceId, user, courseId, moduleId, dto),
    ).rejects.toBe(error);
    await expect(controller.confirmUpload(workspaceId, user, courseId, moduleId)).rejects.toBe(
      error,
    );
  });
});

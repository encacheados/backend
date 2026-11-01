import type { Storage } from '@google-cloud/storage';
import { GcsStorageService } from './gcs-storage.service';

describe('GcsStorageService', () => {
  const key = 'workspaces/ws/resources/res';
  const file = {
    save: jest.fn(),
    getSignedUrl: jest.fn(),
    delete: jest.fn(),
  };
  const bucket = { file: jest.fn(() => file) };
  const storage = { bucket: jest.fn(() => bucket) } as unknown as Storage;
  let service: GcsStorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new GcsStorageService('bucket-test', storage);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('usa el bucket recibido en el constructor', () => {
    expect(storage.bucket).toHaveBeenCalledWith('bucket-test');
  });

  it('save sube el buffer con su contentType en una sola petición', async () => {
    const data = Buffer.from('pdf');

    await service.save(key, data, 'application/pdf');

    expect(bucket.file).toHaveBeenCalledWith(key);
    expect(file.save).toHaveBeenCalledWith(data, {
      contentType: 'application/pdf',
      resumable: false,
    });
  });

  it('getDownloadUrl firma una URL v4 de lectura que vence en 10 minutos', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T12:00:00Z'));
    file.getSignedUrl.mockResolvedValue(['https://storage.test/firmada']);

    const result = await service.getDownloadUrl(key, 'Política.pdf');

    const expiresAt = new Date('2026-11-01T12:10:00Z');
    expect(file.getSignedUrl).toHaveBeenCalledWith({
      version: 'v4',
      action: 'read',
      expires: expiresAt,
      responseDisposition: "attachment; filename*=UTF-8''Pol%C3%ADtica.pdf",
    });
    expect(result).toEqual({ url: 'https://storage.test/firmada', expiresAt });
  });

  it('delete no falla si el objeto ya no existe', async () => {
    await service.delete(key);

    expect(file.delete).toHaveBeenCalledWith({ ignoreNotFound: true });
  });

  it('rechaza keys inválidas sin llamar al bucket', async () => {
    await expect(service.save('../x', Buffer.from('x'), 'text/plain')).rejects.toThrow();
    await expect(service.getDownloadUrl('../x', 'x')).rejects.toThrow();
    await expect(service.delete('../x')).rejects.toThrow();
    expect(bucket.file).not.toHaveBeenCalled();
  });
});

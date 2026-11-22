import type { Storage } from '@google-cloud/storage';
import { GcsStorageService } from './gcs-storage.service';

describe('GcsStorageService', () => {
  const key = 'workspaces/ws/resources/res';
  const file = {
    save: jest.fn(),
    getSignedUrl: jest.fn(),
    getMetadata: jest.fn(),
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

  it('getDownloadUrl firma con inline cuando se pide vista previa', async () => {
    file.getSignedUrl.mockResolvedValue(['https://storage.test/preview']);

    await service.getDownloadUrl(key, 'Política.pdf', 'inline');

    expect(file.getSignedUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        responseDisposition: "inline; filename*=UTF-8''Pol%C3%ADtica.pdf",
      }),
    );
  });

  it('getUploadUrl firma un PUT v4 con el contentType que vence en 15 minutos', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T12:00:00Z'));
    file.getSignedUrl.mockResolvedValue(['https://storage.test/subida']);

    const result = await service.getUploadUrl(key, 'video/mp4');

    const expiresAt = new Date('2026-11-01T12:15:00Z');
    expect(file.getSignedUrl).toHaveBeenCalledWith({
      version: 'v4',
      action: 'write',
      expires: expiresAt,
      contentType: 'video/mp4',
    });
    expect(result).toEqual({
      url: 'https://storage.test/subida',
      method: 'PUT',
      headers: { 'Content-Type': 'video/mp4' },
      expiresAt,
    });
  });

  it('getMetadata convierte el tamaño a número y el md5 de base64 a bytes', async () => {
    const md5 = Buffer.from([1, 2, 3, 4]);
    file.getMetadata.mockResolvedValueOnce([
      { size: '2048', contentType: 'application/pdf', md5Hash: md5.toString('base64') },
    ]);

    await expect(service.getMetadata(key)).resolves.toEqual({
      size: 2048,
      contentType: 'application/pdf',
      md5,
    });
    expect(bucket.file).toHaveBeenCalledWith(key);
  });

  it('getMetadata deja md5 sin definir si GCS no lo entrega', async () => {
    file.getMetadata.mockResolvedValueOnce([{ size: 10, contentType: 'video/mp4' }]);

    await expect(service.getMetadata(key)).resolves.toEqual({
      size: 10,
      contentType: 'video/mp4',
      md5: undefined,
    });
  });

  it('getMetadata devuelve null si el objeto no existe', async () => {
    file.getMetadata.mockRejectedValueOnce(Object.assign(new Error('No such object'), { code: 404 }));

    await expect(service.getMetadata(key)).resolves.toBeNull();
  });

  it('getMetadata propaga los demás errores', async () => {
    const error = Object.assign(new Error('Forbidden'), { code: 403 });
    file.getMetadata.mockRejectedValueOnce(error);

    await expect(service.getMetadata(key)).rejects.toBe(error);
  });

  it('delete no falla si el objeto ya no existe', async () => {
    await service.delete(key);

    expect(file.delete).toHaveBeenCalledWith({ ignoreNotFound: true });
  });

  it('rechaza keys inválidas sin llamar al bucket', async () => {
    await expect(service.save('../x', Buffer.from('x'), 'text/plain')).rejects.toThrow();
    await expect(service.getDownloadUrl('../x', 'x')).rejects.toThrow();
    await expect(service.getUploadUrl('../x', 'text/plain')).rejects.toThrow();
    await expect(service.getMetadata('../x')).rejects.toThrow();
    await expect(service.delete('../x')).rejects.toThrow();
    expect(bucket.file).not.toHaveBeenCalled();
  });
});

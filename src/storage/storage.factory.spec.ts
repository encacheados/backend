import { GcsStorageService } from './gcs-storage.service';
import { LocalStorageService } from './local-storage.service';
import { createStorageService } from './storage.factory';

describe('createStorageService', () => {
  it('con gcs y bucket devuelve GcsStorageService', () => {
    const storage = createStorageService({ STORAGE_DRIVER: 'gcs', GCS_BUCKET: 'bucket-test' });

    expect(storage).toBeInstanceOf(GcsStorageService);
  });

  it('con gcs y sin bucket lanza error', () => {
    expect(() => createStorageService({ STORAGE_DRIVER: 'gcs' })).toThrow(
      'GCS_BUCKET no está definida',
    );
  });

  it('sin driver devuelve LocalStorageService', () => {
    expect(createStorageService({})).toBeInstanceOf(LocalStorageService);
  });

  it('con local y carpeta propia devuelve LocalStorageService', () => {
    const storage = createStorageService({
      STORAGE_DRIVER: 'local',
      LOCAL_STORAGE_DIR: 'tmp-uploads',
      PUBLIC_BASE_URL: 'http://api.test',
    });

    expect(storage).toBeInstanceOf(LocalStorageService);
  });

  it('con un driver desconocido lanza error', () => {
    expect(() => createStorageService({ STORAGE_DRIVER: 's3' })).toThrow('STORAGE_DRIVER inválido');
  });

  it('en producción sin gcs lanza error', () => {
    expect(() => createStorageService({ NODE_ENV: 'production' })).toThrow(
      'En producción STORAGE_DRIVER debe ser gcs',
    );
  });

  it('en producción con gcs y bucket devuelve GcsStorageService', () => {
    const storage = createStorageService({
      NODE_ENV: 'production',
      STORAGE_DRIVER: 'gcs',
      GCS_BUCKET: 'bucket-test',
    });

    expect(storage).toBeInstanceOf(GcsStorageService);
  });
});

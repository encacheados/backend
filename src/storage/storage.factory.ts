import { GcsStorageService } from './gcs-storage.service';
import { LocalStorageService } from './local-storage.service';
import { StorageService } from './storage.service';

export function createStorageService(env: NodeJS.ProcessEnv): StorageService {
  const driver = env.STORAGE_DRIVER || 'local';

  if (driver === 'gcs') {
    if (!env.GCS_BUCKET) {
      throw new Error('GCS_BUCKET no está definida');
    }
    return new GcsStorageService(env.GCS_BUCKET);
  }

  if (driver !== 'local') {
    throw new Error(`STORAGE_DRIVER inválido: ${driver} (usar gcs o local)`);
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('En producción STORAGE_DRIVER debe ser gcs: el disco de Cloud Run no persiste');
  }
  return new LocalStorageService(
    env.LOCAL_STORAGE_DIR || undefined,
    env.PUBLIC_BASE_URL || undefined,
  );
}

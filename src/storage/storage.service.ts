export interface DownloadUrl {
  url: string;
  expiresAt: Date;
}

export const DOWNLOAD_URL_EXPIRATION = 600;

const VALID_KEY = /^[a-zA-Z0-9-]+(\/[a-zA-Z0-9-]+)*$/;

export function assertValidKey(key: string): void {
  if (!VALID_KEY.test(key)) {
    throw new Error(`Key de almacenamiento inválida: ${key}`);
  }
}

export abstract class StorageService {
  abstract save(key: string, data: Buffer, contentType: string): Promise<void>;
  abstract getDownloadUrl(key: string, fileName: string): Promise<DownloadUrl>;
  abstract delete(key: string): Promise<void>;
}

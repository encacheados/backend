export interface DownloadUrl {
  url: string;
  expiresAt: Date;
}

export interface UploadUrl {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface ObjectMetadata {
  size: number;
  contentType?: string;
  md5?: Buffer;
}

export type FileDisposition = 'attachment' | 'inline';

export const DOWNLOAD_URL_EXPIRATION = 600;
export const UPLOAD_URL_EXPIRATION = 900;
export const MS_PER_SECOND = 1000;

const VALID_KEY = /^[a-zA-Z0-9-]+(\/[a-zA-Z0-9-]+)*$/;

export function assertValidKey(key: string): void {
  if (!VALID_KEY.test(key)) {
    throw new Error(`Key de almacenamiento inválida: ${key}`);
  }
}

export function contentDisposition(disposition: FileDisposition, fileName: string): string {
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename*=UTF-8''${encoded}`;
}

export function attachmentDisposition(fileName: string): string {
  return contentDisposition('attachment', fileName);
}

export abstract class StorageService {
  abstract save(key: string, data: Buffer, contentType: string): Promise<void>;
  abstract getDownloadUrl(
    key: string,
    fileName: string,
    disposition?: FileDisposition,
  ): Promise<DownloadUrl>;
  abstract getUploadUrl(key: string, contentType: string): Promise<UploadUrl>;
  abstract getMetadata(key: string): Promise<ObjectMetadata | null>;
  abstract delete(key: string): Promise<void>;
}

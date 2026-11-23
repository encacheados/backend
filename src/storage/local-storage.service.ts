import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, ReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  DOWNLOAD_URL_EXPIRATION,
  DownloadUrl,
  FileDisposition,
  MS_PER_SECOND,
  ObjectMetadata,
  StorageService,
  UPLOAD_URL_EXPIRATION,
  UploadUrl,
  assertValidKey,
} from './storage.service';

export const DEFAULT_LOCAL_STORAGE_DIR = 'uploads';
export const DEFAULT_PUBLIC_BASE_URL = 'http://localhost:8080';

export class UploadTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`El archivo supera el máximo de ${maxBytes} bytes`);
  }
}

export class LocalStorageService extends StorageService {
  private readonly rootDir: string;

  constructor(
    rootDir: string = DEFAULT_LOCAL_STORAGE_DIR,
    private readonly baseUrl: string = DEFAULT_PUBLIC_BASE_URL,
  ) {
    super();
    this.rootDir = resolve(rootDir);
  }

  async save(key: string, data: Buffer): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }

  async write(key: string, source: Readable, maxBytes: number): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    try {
      await pipeline(source, limitSize(maxBytes), createWriteStream(path));
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
  }

  async getDownloadUrl(
    key: string,
    fileName: string,
    disposition: FileDisposition = 'attachment',
  ): Promise<DownloadUrl> {
    const inlineParam = disposition === 'inline' ? '&disposition=inline' : '';
    const url = `${this.urlFor(key)}?name=${encodeURIComponent(fileName)}${inlineParam}`;
    const expiresAt = new Date(Date.now() + DOWNLOAD_URL_EXPIRATION * MS_PER_SECOND);
    return { url, expiresAt };
  }

  async getUploadUrl(key: string, contentType: string): Promise<UploadUrl> {
    const expiresAt = new Date(Date.now() + UPLOAD_URL_EXPIRATION * MS_PER_SECOND);
    return {
      url: this.urlFor(key),
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      expiresAt,
    };
  }

  async getMetadata(key: string): Promise<ObjectMetadata | null> {
    const path = this.pathFor(key);
    try {
      const { size } = await stat(path);
      const hash = createHash('md5');
      await pipeline(createReadStream(path), hash);
      return { size, md5: hash.digest() };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  async read(key: string): Promise<ReadStream> {
    const path = this.pathFor(key);
    await stat(path);
    return createReadStream(path);
  }

  private urlFor(key: string): string {
    assertValidKey(key);
    return `${this.baseUrl}/api/local-storage/${encodeURIComponent(key)}`;
  }

  private pathFor(key: string): string {
    assertValidKey(key);
    return join(this.rootDir, key);
  }
}

function limitSize(maxBytes: number): Transform {
  let received = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      if (received > maxBytes) {
        callback(new UploadTooLargeError(maxBytes));
        return;
      }
      callback(null, chunk);
    },
  });
}

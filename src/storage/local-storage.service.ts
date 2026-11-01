import { createReadStream, ReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  DOWNLOAD_URL_EXPIRATION,
  DownloadUrl,
  MS_PER_SECOND,
  StorageService,
  assertValidKey,
} from './storage.service';

export const DEFAULT_LOCAL_STORAGE_DIR = 'uploads';
export const DEFAULT_PUBLIC_BASE_URL = 'http://localhost:8080';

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

  async getDownloadUrl(key: string, fileName: string): Promise<DownloadUrl> {
    assertValidKey(key);
    const url =
      `${this.baseUrl}/api/local-storage/${encodeURIComponent(key)}` +
      `?name=${encodeURIComponent(fileName)}`;
    const expiresAt = new Date(Date.now() + DOWNLOAD_URL_EXPIRATION * MS_PER_SECOND);
    return { url, expiresAt };
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  async read(key: string): Promise<ReadStream> {
    const path = this.pathFor(key);
    await stat(path);
    return createReadStream(path);
  }

  private pathFor(key: string): string {
    assertValidKey(key);
    return join(this.rootDir, key);
  }
}

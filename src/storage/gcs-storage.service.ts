import { Bucket, Storage } from '@google-cloud/storage';
import {
  DOWNLOAD_URL_EXPIRATION,
  DownloadUrl,
  StorageService,
  assertValidKey,
} from './storage.service';

const MS_PER_SECOND = 1000;

export class GcsStorageService extends StorageService {
  private readonly bucket: Bucket;

  constructor(bucketName: string, storage: Storage = new Storage()) {
    super();
    this.bucket = storage.bucket(bucketName);
  }

  async save(key: string, data: Buffer, contentType: string): Promise<void> {
    assertValidKey(key);
    await this.bucket.file(key).save(data, { contentType, resumable: false });
  }

  async getDownloadUrl(key: string, fileName: string): Promise<DownloadUrl> {
    assertValidKey(key);
    const expiresAt = new Date(Date.now() + DOWNLOAD_URL_EXPIRATION * MS_PER_SECOND);
    const [url] = await this.bucket.file(key).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: expiresAt,
      responseDisposition: `attachment; filename*=UTF-8''${encodeRfc5987(fileName)}`,
    });
    return { url, expiresAt };
  }

  async delete(key: string): Promise<void> {
    assertValidKey(key);
    await this.bucket.file(key).delete({ ignoreNotFound: true });
  }
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

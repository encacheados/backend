import { Bucket, Storage } from '@google-cloud/storage';
import {
  DOWNLOAD_URL_EXPIRATION,
  DownloadUrl,
  MS_PER_SECOND,
  StorageService,
  assertValidKey,
  attachmentDisposition,
} from './storage.service';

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
      responseDisposition: attachmentDisposition(fileName),
    });
    return { url, expiresAt };
  }

  async delete(key: string): Promise<void> {
    assertValidKey(key);
    await this.bucket.file(key).delete({ ignoreNotFound: true });
  }
}

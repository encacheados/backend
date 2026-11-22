import { Bucket, Storage } from '@google-cloud/storage';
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
  contentDisposition,
} from './storage.service';

const NOT_FOUND = 404;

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

  async getDownloadUrl(
    key: string,
    fileName: string,
    disposition: FileDisposition = 'attachment',
  ): Promise<DownloadUrl> {
    assertValidKey(key);
    const expiresAt = new Date(Date.now() + DOWNLOAD_URL_EXPIRATION * MS_PER_SECOND);
    const [url] = await this.bucket.file(key).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: expiresAt,
      responseDisposition: contentDisposition(disposition, fileName),
    });
    return { url, expiresAt };
  }

  async getUploadUrl(key: string, contentType: string): Promise<UploadUrl> {
    assertValidKey(key);
    const expiresAt = new Date(Date.now() + UPLOAD_URL_EXPIRATION * MS_PER_SECOND);
    const [url] = await this.bucket.file(key).getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: expiresAt,
      contentType,
    });
    return { url, method: 'PUT', headers: { 'Content-Type': contentType }, expiresAt };
  }

  async getMetadata(key: string): Promise<ObjectMetadata | null> {
    assertValidKey(key);
    try {
      const [metadata] = await this.bucket.file(key).getMetadata();
      return {
        size: Number(metadata.size),
        contentType: metadata.contentType,
        md5: metadata.md5Hash ? Buffer.from(metadata.md5Hash, 'base64') : undefined,
      };
    } catch (error) {
      if ((error as { code?: number }).code === NOT_FOUND) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    assertValidKey(key);
    await this.bucket.file(key).delete({ ignoreNotFound: true });
  }
}

import archiver from 'archiver';
import { Readable } from 'stream';
import { CertificateFile } from './certificates.types';

export const MAX_CERTIFICATES_PER_ZIP = 50;
export const CERTIFICATES_ZIP_NAME = 'certificados.zip';

export function buildZipStream(files: CertificateFile[]): Readable {
  const archive = archiver('zip');
  for (const { fileName, content } of files) {
    archive.append(content, { name: fileName });
  }
  archive.finalize().catch(() => undefined);
  return archive;
}

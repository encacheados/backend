import { extname } from 'node:path';

const PREVIEW_TYPES: Readonly<Record<string, string>> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export function previewTypeFor(fileName: string): string | undefined {
  return PREVIEW_TYPES[extname(fileName).toLowerCase()];
}

export function isPreviewable(mimeType: string): boolean {
  return Object.values(PREVIEW_TYPES).includes(mimeType);
}

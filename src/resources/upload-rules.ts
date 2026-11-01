import {
  BadRequestException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { extname, posix } from 'node:path';
import type { ObjectMetadata } from '../storage/storage.service';

const MB = 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 20 * MB;
export const MAX_VIDEO_BYTES = 200 * MB;
export const MAX_FILE_NAME_LENGTH = 200;
export const DEFAULT_FILE_NAME = 'archivo';

export interface AllowedType {
  extensions: readonly string[];
  maxBytes: number;
}

export const ALLOWED_TYPES: Readonly<Record<string, AllowedType>> = {
  'application/pdf': { extensions: ['.pdf'], maxBytes: MAX_DOCUMENT_BYTES },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    extensions: ['.docx'],
    maxBytes: MAX_DOCUMENT_BYTES,
  },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
    extensions: ['.xlsx'],
    maxBytes: MAX_DOCUMENT_BYTES,
  },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': {
    extensions: ['.pptx'],
    maxBytes: MAX_DOCUMENT_BYTES,
  },
  'image/png': { extensions: ['.png'], maxBytes: MAX_DOCUMENT_BYTES },
  'image/jpeg': { extensions: ['.jpg', '.jpeg'], maxBytes: MAX_DOCUMENT_BYTES },
  'video/mp4': { extensions: ['.mp4'], maxBytes: MAX_VIDEO_BYTES },
  'video/webm': { extensions: ['.webm'], maxBytes: MAX_VIDEO_BYTES },
};

export interface DeclaredUpload {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

export function normalizeFileName(originalName: string): string {
  const base = posix.basename(originalName.replace(/\\/g, '/')).replace(CONTROL_CHARS, '').trim();
  if (!base) return DEFAULT_FILE_NAME;
  if (base.length <= MAX_FILE_NAME_LENGTH) return base;

  const extension = extname(base);
  return base.slice(0, MAX_FILE_NAME_LENGTH - extension.length) + extension;
}

export function assertAllowedUpload({ fileName, mimeType, sizeBytes }: DeclaredUpload): void {
  if (sizeBytes <= 0) {
    throw new BadRequestException('El archivo está vacío');
  }

  const allowed = ALLOWED_TYPES[mimeType];
  const extension = extname(normalizeFileName(fileName)).toLowerCase();
  if (!allowed?.extensions.includes(extension)) {
    throw new UnsupportedMediaTypeException(
      'Tipo de archivo no permitido. Se aceptan PDF, DOCX, XLSX, PPTX, PNG, JPG, MP4 y WEBM',
    );
  }
  if (sizeBytes > allowed.maxBytes) {
    throw new PayloadTooLargeException(
      `El archivo supera el máximo de ${allowed.maxBytes / MB} MB para este tipo`,
    );
  }
}

export function assertUploadMatches(
  metadata: ObjectMetadata,
  declared: Pick<DeclaredUpload, 'mimeType' | 'sizeBytes'>,
): void {
  if (metadata.size !== declared.sizeBytes) {
    throw new UnprocessableEntityException(
      'El archivo subido no tiene el tamaño declarado. Vuelve a subirlo',
    );
  }
  if (metadata.contentType !== undefined && metadata.contentType !== declared.mimeType) {
    throw new UnprocessableEntityException(
      'El archivo subido no tiene el tipo declarado. Vuelve a subirlo',
    );
  }
}

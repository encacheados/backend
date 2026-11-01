import { BadRequestException, UnsupportedMediaTypeException } from '@nestjs/common';
import { extname, posix } from 'node:path';

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_FILE_NAME_LENGTH = 200;
export const DEFAULT_FILE_NAME = 'archivo';

export const ALLOWED_TYPES: Readonly<Record<string, readonly string[]>> = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
};

export interface UploadedFileInfo {
  originalname: string;
  mimetype: string;
  size: number;
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

export function normalizeFileName(originalName: string): string {
  const base = posix.basename(originalName.replace(/\\/g, '/')).replace(CONTROL_CHARS, '').trim();
  if (!base) return DEFAULT_FILE_NAME;
  if (base.length <= MAX_FILE_NAME_LENGTH) return base;

  const extension = extname(base);
  return base.slice(0, MAX_FILE_NAME_LENGTH - extension.length) + extension;
}

export function assertAllowedFile(file: UploadedFileInfo | undefined): void {
  if (!file) {
    throw new BadRequestException('Falta el archivo en el campo "file"');
  }
  if (file.size === 0) {
    throw new BadRequestException('El archivo está vacío');
  }

  const extensions = ALLOWED_TYPES[file.mimetype];
  const extension = extname(normalizeFileName(file.originalname)).toLowerCase();
  if (!extensions?.includes(extension)) {
    throw new UnsupportedMediaTypeException(
      'Tipo de archivo no permitido. Se aceptan PDF, DOCX, XLSX, PPTX, PNG y JPG',
    );
  }
}

import {
  BadRequestException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  DEFAULT_FILE_NAME,
  MAX_DOCUMENT_BYTES,
  MAX_FILE_NAME_LENGTH,
  MAX_VIDEO_BYTES,
  assertAllowedUpload,
  assertUploadMatches,
  normalizeFileName,
} from './upload-rules';

const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MP4 = 'video/mp4';

function declared(fileName: string, mimeType: string, sizeBytes = 10) {
  return { fileName, mimeType, sizeBytes };
}

describe('normalizeFileName', () => {
  it('conserva tildes y ñ', () => {
    expect(normalizeFileName('Política de compañía.pdf')).toBe('Política de compañía.pdf');
  });

  it('se queda solo con el nombre, sin carpetas de Windows ni de Unix', () => {
    expect(normalizeFileName('C:\\fakepath\\informe.pdf')).toBe('informe.pdf');
    expect(normalizeFileName('../../etc/informe.pdf')).toBe('informe.pdf');
  });

  it('quita caracteres de control', () => {
    expect(normalizeFileName('in\u0000for\nme.pdf')).toBe('informe.pdf');
  });

  it('corta los nombres largos sin perder la extensión', () => {
    const name = normalizeFileName(`${'a'.repeat(300)}.pdf`);

    expect(name).toHaveLength(MAX_FILE_NAME_LENGTH);
    expect(name.endsWith('.pdf')).toBe(true);
  });

  it('usa un nombre por defecto si no queda nada', () => {
    expect(normalizeFileName('\u0000 ')).toBe(DEFAULT_FILE_NAME);
  });
});

describe('assertAllowedUpload', () => {
  it.each([
    ['Política.pdf', PDF, MAX_DOCUMENT_BYTES],
    ['Reglamento.docx', DOCX, 10],
    ['foto.JPG', 'image/jpeg', 10],
    ['foto.jpeg', 'image/jpeg', 10],
    ['Cápsula.mp4', MP4, MAX_VIDEO_BYTES],
    ['Cápsula.webm', 'video/webm', 10],
  ])('acepta %s (%s, %d bytes)', (name, mimeType, size) => {
    expect(() => assertAllowedUpload(declared(name, mimeType, size))).not.toThrow();
  });

  it.each([0, -1])('responde 400 si el tamaño es %d', (size) => {
    expect(() => assertAllowedUpload(declared('vacio.pdf', PDF, size))).toThrow(
      BadRequestException,
    );
  });

  it.each([
    ['programa.exe', 'application/x-msdownload'],
    ['documento.pdf', 'image/png'],
    ['documento.png', PDF],
    ['sin-extension', PDF],
  ])('responde 415 a %s (%s)', (name, mimeType) => {
    expect(() => assertAllowedUpload(declared(name, mimeType))).toThrow(
      UnsupportedMediaTypeException,
    );
  });

  it.each([
    ['Política.pdf', PDF, MAX_DOCUMENT_BYTES + 1],
    ['Cápsula.mp4', MP4, MAX_VIDEO_BYTES + 1],
  ])('responde 413 a %s sobre el máximo de su tipo', (name, mimeType, size) => {
    expect(() => assertAllowedUpload(declared(name, mimeType, size))).toThrow(
      PayloadTooLargeException,
    );
  });

  it('aplica el máximo de documentos a un video disfrazado de PDF', () => {
    expect(() => assertAllowedUpload(declared('video.pdf', PDF, MAX_VIDEO_BYTES))).toThrow(
      PayloadTooLargeException,
    );
  });
});

describe('assertUploadMatches', () => {
  const expected = { mimeType: PDF, sizeBytes: 2048 };

  it('acepta un objeto con el tamaño y el tipo declarados', () => {
    expect(() => assertUploadMatches({ size: 2048, contentType: PDF }, expected)).not.toThrow();
  });

  it('acepta un objeto sin contentType (driver local)', () => {
    expect(() => assertUploadMatches({ size: 2048 }, expected)).not.toThrow();
  });

  it('responde 422 si el tamaño no calza', () => {
    expect(() => assertUploadMatches({ size: 4096, contentType: PDF }, expected)).toThrow(
      UnprocessableEntityException,
    );
  });

  it('responde 422 si el tipo no calza', () => {
    expect(() => assertUploadMatches({ size: 2048, contentType: MP4 }, expected)).toThrow(
      UnprocessableEntityException,
    );
  });
});

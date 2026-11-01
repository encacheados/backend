import { BadRequestException, UnsupportedMediaTypeException } from '@nestjs/common';
import {
  DEFAULT_FILE_NAME,
  MAX_FILE_NAME_LENGTH,
  UploadedFileInfo,
  assertAllowedFile,
  normalizeFileName,
} from './upload-rules';

const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function upload(originalname: string, mimetype: string, size = 10): UploadedFileInfo {
  return { originalname, mimetype, size };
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

describe('assertAllowedFile', () => {
  it.each([
    ['Política.pdf', PDF],
    ['Reglamento.docx', DOCX],
    ['foto.JPG', 'image/jpeg'],
    ['foto.jpeg', 'image/jpeg'],
  ])('acepta %s', (name, mimetype) => {
    expect(() => assertAllowedFile(upload(name, mimetype))).not.toThrow();
  });

  it('responde 400 si no viene archivo', () => {
    expect(() => assertAllowedFile(undefined)).toThrow(BadRequestException);
  });

  it('responde 400 si el archivo está vacío', () => {
    expect(() => assertAllowedFile(upload('vacio.pdf', PDF, 0))).toThrow(BadRequestException);
  });

  it.each([
    ['programa.exe', 'application/x-msdownload'],
    ['documento.pdf', 'image/png'],
    ['documento.png', PDF],
    ['sin-extension', PDF],
  ])('responde 415 a %s (%s)', (name, mimetype) => {
    expect(() => assertAllowedFile(upload(name, mimetype))).toThrow(UnsupportedMediaTypeException);
  });
});

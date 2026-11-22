import { inflateSync } from 'node:zlib';
import { renderCertificatePdf } from './certificate-pdf.renderer';
import { CertificatePdfData } from './certificates.types';

const HOLDER_MAX_SIZE = 42.1;
const HOLDER_MIN_SIZE = 16.84;
const COURSE_MIN_SIZE = 12.63;
const ELLIPSIS_CODE_POINT = '2026';

describe('renderCertificatePdf', () => {
  const data: CertificatePdfData = {
    certificateId: '6f1c2a4e-1b2c-4d5e-8f90-123456789abc',
    holderName: 'Ana Pérez Muñoz',
    courseTitle: 'Inducción a seguridad',
    workspaceName: 'Operaciones',
    issuedAt: new Date('2026-10-25T12:00:00Z'),
  };

  function countPages(pdf: Buffer): number {
    return pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;
  }

  function readInflatedStreams(pdf: Buffer): string[] {
    const source = pdf.toString('latin1');
    const matches = source.matchAll(/stream\r?\n([\s\S]*?)\r?\n?endstream/g);
    return Array.from(matches, ([, content]) =>
      inflateSync(Buffer.from(content, 'latin1'), { finishFlush: 1 }).toString('latin1'),
    );
  }

  function readFontSizes(pdf: Buffer): number[] {
    const content = readInflatedStreams(pdf).join('\n');
    return Array.from(content.matchAll(/\/F\d+ ([\d.]+) Tf/g), ([, size]) => Number(size));
  }

  function readUnicodeMaps(pdf: Buffer): string {
    return readInflatedStreams(pdf)
      .filter((stream) => stream.includes('begincmap'))
      .join('\n')
      .toLowerCase();
  }

  function hasSize(sizes: number[], expected: number): boolean {
    return sizes.some((size) => Math.abs(size - expected) < 0.01);
  }

  it('devuelve un PDF', async () => {
    const pdf = await renderCertificatePdf(data);

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('cabe en una sola página', async () => {
    const pdf = await renderCertificatePdf(data);

    expect(countPages(pdf)).toBe(1);
  });

  it('cabe en una sola página aunque el nombre y el título sean largos', async () => {
    const pdf = await renderCertificatePdf({
      ...data,
      holderName: 'María José de los Ángeles Fernández-Valenzuela Rodríguez',
      courseTitle: 'Curso '.repeat(30),
    });

    expect(countPages(pdf)).toBe(1);
  });

  it('incrusta las fuentes del diseño', async () => {
    const source = (await renderCertificatePdf(data)).toString('latin1');

    expect(source).toMatch(/FontName \/[A-Z]+\+BricolageGrotesque-Bold/);
    expect(source).toMatch(/FontName \/[A-Z]+\+Lato-Regular/);
    expect(source).toMatch(/FontName \/[A-Z]+\+Lato-Bold/);
  });

  it('conserva tildes y eñes', async () => {
    const pdf = await renderCertificatePdf({
      ...data,
      holderName: 'áéíóú ñ',
      courseTitle: 'ÁÉÍÓÚ Ñ ü',
    });
    const unicodeMaps = readUnicodeMaps(pdf);

    [
      '00e1',
      '00e9',
      '00ed',
      '00f3',
      '00fa',
      '00f1',
      '00c1',
      '00c9',
      '00cd',
      '00d3',
      '00da',
      '00d1',
      '00fc',
    ].forEach((codePoint) => expect(unicodeMaps).toContain(codePoint));
  });

  it('usa el tamaño completo y no recorta los textos normales', async () => {
    const pdf = await renderCertificatePdf(data);
    const sizes = readFontSizes(pdf);

    expect(hasSize(sizes, HOLDER_MAX_SIZE)).toBe(true);
    expect(hasSize(sizes, COURSE_MIN_SIZE)).toBe(false);
    expect(readUnicodeMaps(pdf)).not.toContain(ELLIPSIS_CODE_POINT);
  });

  it('llega al tamaño mínimo y recorta con puntos suspensivos en textos extremos', async () => {
    const pdf = await renderCertificatePdf({
      ...data,
      holderName: 'Nombre '.repeat(800),
      courseTitle: 'Curso '.repeat(2000),
      workspaceName: 'Workspace '.repeat(500),
    });
    const sizes = readFontSizes(pdf);

    expect(countPages(pdf)).toBe(1);
    expect(hasSize(sizes, HOLDER_MAX_SIZE)).toBe(false);
    expect(hasSize(sizes, HOLDER_MIN_SIZE)).toBe(true);
    expect(hasSize(sizes, COURSE_MIN_SIZE)).toBe(true);
    expect(readUnicodeMaps(pdf)).toContain(ELLIPSIS_CODE_POINT);
  });

  it('cabe en una sola página con textos sin espacios', async () => {
    const pdf = await renderCertificatePdf({
      ...data,
      holderName: 'X'.repeat(5000),
      courseTitle: 'Y'.repeat(5000),
      workspaceName: 'Z'.repeat(5000),
    });

    expect(countPages(pdf)).toBe(1);
  });
});

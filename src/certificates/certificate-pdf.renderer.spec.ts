import { renderCertificatePdf } from './certificate-pdf.renderer';
import { CertificatePdfData } from './certificates.types';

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
});

import { samplePdf } from './sample-pdf';

describe('samplePdf', () => {
  const pdf = samplePdf('Señalética (zona) \\ norte').toString('ascii');

  it('es un PDF con cabecera y fin de archivo', () => {
    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdf.endsWith('%%EOF\n')).toBe(true);
  });

  it('quita tildes y escapa paréntesis y barras del título', () => {
    expect(pdf).toContain('(Senaletica \\(zona\\) \\\\ norte) Tj');
  });

  it('el xref apunta al inicio de cada objeto', () => {
    const startxref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(startxref).startsWith('xref')).toBe(true);

    const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((offset, i) => expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});

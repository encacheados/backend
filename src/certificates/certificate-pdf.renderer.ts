import PDFDocument from 'pdfkit';
import { CertificatePdfData, TextStyle } from './certificates.types';

const FRAME_MARGIN = 30;
const CONTENT_MARGIN = 80;
const FOOTER_OFFSET = 60;
const ISSUE_DATE_FORMAT = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'America/Santiago',
  dateStyle: 'long',
});

export function renderCertificatePdf(data: CertificatePdfData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
  const buffer = collectBuffer(doc);

  drawFrame(doc);
  drawBody(doc, data);
  drawFooter(doc, data.certificateId);
  doc.end();

  return buffer;
}

function collectBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}

function drawFrame(doc: PDFKit.PDFDocument): void {
  const { width, height } = doc.page;
  doc
    .lineWidth(3)
    .rect(FRAME_MARGIN, FRAME_MARGIN, width - 2 * FRAME_MARGIN, height - 2 * FRAME_MARGIN)
    .stroke();
}

function drawBody(doc: PDFKit.PDFDocument, data: CertificatePdfData): void {
  doc.y = 130;
  writeCentered(doc, 'Certificado', { font: 'Helvetica-Bold', size: 40 });
  doc.moveDown(1.2);
  writeCentered(doc, 'Se certifica que', { font: 'Helvetica', size: 16 });
  doc.moveDown(0.6);
  writeCentered(doc, data.holderName, { font: 'Helvetica-Bold', size: 28, maxLines: 2 });
  doc.moveDown(0.6);
  writeCentered(doc, 'completó el curso', { font: 'Helvetica', size: 16 });
  doc.moveDown(0.6);
  writeCentered(doc, data.courseTitle, { font: 'Helvetica-Bold', size: 22, maxLines: 2 });
  doc.moveDown(1.2);
  writeCentered(doc, `${data.workspaceName} · ${formatIssueDate(data.issuedAt)}`, {
    font: 'Helvetica',
    size: 14,
  });
}

function drawFooter(doc: PDFKit.PDFDocument, certificateId: string): void {
  doc.y = doc.page.height - FOOTER_OFFSET;
  writeCentered(doc, `ID del certificado: ${certificateId}`, { font: 'Helvetica', size: 9 });
}

function writeCentered(doc: PDFKit.PDFDocument, text: string, style: TextStyle): void {
  doc.font(style.font).fontSize(style.size);
  doc.text(text, CONTENT_MARGIN, doc.y, {
    align: 'center',
    width: doc.page.width - 2 * CONTENT_MARGIN,
    height: calculateMaxHeight(doc, style),
    ellipsis: true,
  });
}

function calculateMaxHeight(doc: PDFKit.PDFDocument, { maxLines = 1 }: TextStyle): number {
  return doc.currentLineHeight(true) * maxLines;
}

function formatIssueDate(issuedAt: Date): string {
  return ISSUE_DATE_FORMAT.format(issuedAt);
}

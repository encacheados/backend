import PDFDocument from 'pdfkit';
import { drawCertificateBackground } from './certificate-background';
import { loadCertificateFonts } from './certificate-fonts';
import {
  CertificatePdfData,
  CourseTextParts,
  FittedTextStyle,
  TextStyle,
} from './certificates.types';

const DESIGN_WIDTH = 2000;
const POINTS_PER_DESIGN_PIXEL = 0.421;
const SIZE_STEP = 2;
const HEIGHT_TOLERANCE = 0.01;
const MAX_TEXT_LENGTH = 300;
const ELLIPSIS = '…';
const BODY_BOLD_ASCENT_RATIO = 0.987;

const TITLE_FONT = 'CertificateTitle';
const BODY_FONT = 'CertificateBody';
const BODY_BOLD_FONT = 'CertificateBodyBold';

const BLACK = '#000000';
const TEAL = '#126A85';
const SECONDARY_TEXT = '#5F6B73';

const TITLE_STYLE: TextStyle = {
  font: TITLE_FONT,
  size: 150,
  color: BLACK,
  top: 270,
  width: 1100,
};
const SUBTITLE_STYLE: TextStyle = {
  font: BODY_BOLD_FONT,
  size: 50,
  color: TEAL,
  top: 460,
  width: 1100,
  characterSpacing: 6,
};
const AWARDED_STYLE: TextStyle = {
  font: BODY_FONT,
  size: 44,
  color: BLACK,
  top: 600,
  width: 1100,
};
const HOLDER_STYLE: FittedTextStyle = {
  font: BODY_BOLD_FONT,
  size: 100,
  minSize: 40,
  color: BLACK,
  top: 680,
  width: 1240,
};
const THANKS_STYLE: TextStyle = {
  font: BODY_FONT,
  size: 46,
  color: TEAL,
  top: 850,
  width: 1200,
};
const COURSE_STYLE: FittedTextStyle = {
  font: BODY_FONT,
  size: 40,
  minSize: 30,
  color: BLACK,
  top: 935,
  width: 1240,
  maxLines: 3,
};
const FOOTER_STYLE: TextStyle = {
  font: BODY_FONT,
  size: 24,
  color: SECONDARY_TEXT,
  top: 1255,
  width: 900,
};

const HOLDER_LINE_TOP = 825;
const HOLDER_LINE_WIDTH = 1240;
const HOLDER_LINE_THICKNESS = 3;

const ISSUE_DATE_FORMAT = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'America/Santiago',
  dateStyle: 'long',
});

export function renderCertificatePdf(data: CertificatePdfData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
  const buffer = collectBuffer(doc);

  registerFonts(doc);
  drawCertificateBackground(doc);
  drawHeading(doc);
  drawHolder(doc, data.holderName);
  drawCourseDetails(doc, data);
  drawFooter(doc, data);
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

function registerFonts(doc: PDFKit.PDFDocument): void {
  const fonts = loadCertificateFonts();
  doc.registerFont(TITLE_FONT, fonts.title);
  doc.registerFont(BODY_FONT, fonts.body);
  doc.registerFont(BODY_BOLD_FONT, fonts.bodyBold);
}

function drawHeading(doc: PDFKit.PDFDocument): void {
  writeCentered(doc, 'CERTIFICADO', TITLE_STYLE);
  writeCentered(doc, 'DE FINALIZACIÓN', SUBTITLE_STYLE);
}

function drawHolder(doc: PDFKit.PDFDocument, holderName: string): void {
  writeCentered(doc, 'Otorgado a:', AWARDED_STYLE);
  drawHolderName(doc, holderName);
  drawHolderLine(doc);
}

function drawHolderName(doc: PDFKit.PDFDocument, holderName: string): void {
  const text = clipText(holderName);
  const size = findFittingSize(doc, text, HOLDER_STYLE);
  writeCentered(doc, text, { ...HOLDER_STYLE, size, top: calculateHolderTop(size) });
}

function calculateHolderTop(size: number): number {
  return HOLDER_STYLE.top + (HOLDER_STYLE.size - size) * BODY_BOLD_ASCENT_RATIO;
}

function drawHolderLine(doc: PDFKit.PDFDocument): void {
  const left = toPoints((DESIGN_WIDTH - HOLDER_LINE_WIDTH) / 2);
  const top = toPoints(HOLDER_LINE_TOP);
  doc
    .moveTo(left, top)
    .lineTo(left + toPoints(HOLDER_LINE_WIDTH), top)
    .lineWidth(toPoints(HOLDER_LINE_THICKNESS))
    .stroke(TEAL);
}

function drawCourseDetails(doc: PDFKit.PDFDocument, data: CertificatePdfData): void {
  writeCentered(doc, 'Agradecemos su participación', THANKS_STYLE);
  drawCourseText(doc, data);
}

function drawCourseText(doc: PDFKit.PDFDocument, data: CertificatePdfData): void {
  const text = buildFittingCourseText(doc, data);
  const size = findFittingSize(doc, text, COURSE_STYLE);
  writeCentered(doc, text, { ...COURSE_STYLE, size });
}

function buildFittingCourseText(doc: PDFKit.PDFDocument, data: CertificatePdfData): string {
  const smallestStyle = { ...COURSE_STYLE, size: COURSE_STYLE.minSize };
  let parts = clipCourseParts(data);
  while (!fitsInLines(doc, buildCourseText(parts), smallestStyle)) {
    parts = shortenLongestPart(parts);
  }
  return buildCourseText(parts);
}

function clipCourseParts({ courseTitle, workspaceName }: CourseTextParts): CourseTextParts {
  return { courseTitle: clipText(courseTitle), workspaceName: clipText(workspaceName) };
}

function shortenLongestPart({ courseTitle, workspaceName }: CourseTextParts): CourseTextParts {
  if (courseTitle.length >= workspaceName.length) {
    return { courseTitle: shortenText(courseTitle), workspaceName };
  }
  return { courseTitle, workspaceName: shortenText(workspaceName) };
}

function shortenText(text: string): string {
  const withoutEllipsis = text.endsWith(ELLIPSIS) ? text.slice(0, -1) : text;
  return `${withoutEllipsis.slice(0, -1).trimEnd()}${ELLIPSIS}`;
}

function buildCourseText({ courseTitle, workspaceName }: CourseTextParts): string {
  return `Por haber completado el curso "${courseTitle}", realizado como parte del programa de formación de ${workspaceName}.`;
}

function drawFooter(doc: PDFKit.PDFDocument, data: CertificatePdfData): void {
  writeCentered(doc, `${formatIssueDate(data.issuedAt)} · ID: ${data.certificateId}`, FOOTER_STYLE);
}

function formatIssueDate(issuedAt: Date): string {
  return ISSUE_DATE_FORMAT.format(issuedAt);
}

function clipText(text: string): string {
  return text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}${ELLIPSIS}` : text;
}

function findFittingSize(doc: PDFKit.PDFDocument, text: string, style: FittedTextStyle): number {
  let size = style.size;
  while (size > style.minSize && !fitsInLines(doc, text, { ...style, size })) {
    size = Math.max(size - SIZE_STEP, style.minSize);
  }
  return size;
}

function fitsInLines(doc: PDFKit.PDFDocument, text: string, style: TextStyle): boolean {
  doc.font(style.font).fontSize(toPoints(style.size));
  const textHeight = doc.heightOfString(text, { width: toPoints(style.width) });
  return textHeight <= calculateMaxHeight(doc, style) + HEIGHT_TOLERANCE;
}

function writeCentered(doc: PDFKit.PDFDocument, text: string, style: TextStyle): void {
  doc.font(style.font).fontSize(toPoints(style.size)).fillColor(style.color);
  doc.text(text, toPoints((DESIGN_WIDTH - style.width) / 2), toPoints(style.top), {
    align: 'center',
    width: toPoints(style.width),
    height: calculateMaxHeight(doc, style),
    ellipsis: true,
    characterSpacing: style.characterSpacing ?? 0,
  });
}

function calculateMaxHeight(doc: PDFKit.PDFDocument, { maxLines = 1 }: TextStyle): number {
  return doc.currentLineHeight(true) * maxLines;
}

function toPoints(designPixels: number): number {
  return designPixels * POINTS_PER_DESIGN_PIXEL;
}

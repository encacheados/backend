import { CurveLayer, MedalPoint } from './certificates.types';

const DESIGN_WIDTH = 2000;
const DESIGN_HEIGHT = 1414;

const CURVE_LAYERS: CurveLayer[] = [
  { color: '#BEDFF9', path: 'M0 0 H720 C640 130 470 150 320 215 C180 275 110 400 0 560 Z' },
  { color: '#FFFFFF', path: 'M0 0 H660 C585 105 430 125 290 185 C155 245 90 360 0 490 Z' },
  { color: '#126A85', path: 'M0 0 H630 C560 90 410 108 270 165 C140 220 75 335 0 450 Z' },
  { color: '#88BFCD', path: 'M0 0 H500 C430 70 320 85 210 130 C110 172 50 260 0 340 Z' },
];

const MEDAL_CENTER_X = 1720;
const MEDAL_CENTER_Y = 235;
const MEDAL_RADIUS = 135;
const MEDAL_RING_RADIUS = 98;
const MEDAL_SCALLOPS = 24;
const MEDAL_SCALLOP_DEPTH = 7;
const MEDAL_POINTS = 240;
const MEDAL_GRADIENT_STOPS: [number, string][] = [
  [0, '#FFF3B8'],
  [0.55, '#E9B949'],
  [1, '#B7791F'],
];
const MEDAL_RING_COLOR = '#FFF3B8';
const MEDAL_RING_WIDTH = 4;

export function drawCertificateBackground(doc: PDFKit.PDFDocument): void {
  doc.save();
  scaleToDesign(doc);
  drawCurves(doc);
  drawMirroredCurves(doc);
  drawMedal(doc);
  doc.restore();
}

function scaleToDesign(doc: PDFKit.PDFDocument): void {
  doc.scale(doc.page.width / DESIGN_WIDTH, doc.page.height / DESIGN_HEIGHT);
}

function drawCurves(doc: PDFKit.PDFDocument): void {
  CURVE_LAYERS.forEach(({ color, path }) => doc.path(path).fill(color));
}

function drawMirroredCurves(doc: PDFKit.PDFDocument): void {
  doc.save();
  doc.transform(-1, 0, 0, -1, DESIGN_WIDTH, DESIGN_HEIGHT);
  drawCurves(doc);
  doc.restore();
}

function drawMedal(doc: PDFKit.PDFDocument): void {
  drawMedalBody(doc);
  drawMedalRing(doc);
}

function drawMedalBody(doc: PDFKit.PDFDocument): void {
  doc.polygon(...buildScallopedEdge()).fill(buildMedalGradient(doc));
}

function buildScallopedEdge(): MedalPoint[] {
  return Array.from({ length: MEDAL_POINTS }, (_, index) =>
    buildScallopPoint((index / MEDAL_POINTS) * 2 * Math.PI),
  );
}

function buildScallopPoint(angle: number): MedalPoint {
  const radius = MEDAL_RADIUS + MEDAL_SCALLOP_DEPTH * Math.cos(MEDAL_SCALLOPS * angle);
  return [MEDAL_CENTER_X + radius * Math.cos(angle), MEDAL_CENTER_Y + radius * Math.sin(angle)];
}

function buildMedalGradient(doc: PDFKit.PDFDocument): PDFKit.PDFGradient {
  const gradient = doc.radialGradient(
    MEDAL_CENTER_X,
    MEDAL_CENTER_Y,
    0,
    MEDAL_CENTER_X,
    MEDAL_CENTER_Y,
    MEDAL_RADIUS + MEDAL_SCALLOP_DEPTH,
  );
  MEDAL_GRADIENT_STOPS.forEach(([offset, color]) => gradient.stop(offset, color));
  return gradient;
}

function drawMedalRing(doc: PDFKit.PDFDocument): void {
  doc
    .circle(MEDAL_CENTER_X, MEDAL_CENTER_Y, MEDAL_RING_RADIUS)
    .lineWidth(MEDAL_RING_WIDTH)
    .stroke(MEDAL_RING_COLOR);
}

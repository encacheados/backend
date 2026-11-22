export interface CertificatePdfData {
  certificateId: string;
  holderName: string;
  courseTitle: string;
  workspaceName: string;
  issuedAt: Date;
}

export interface TextStyle {
  font: string;
  size: number;
  color: string;
  top: number;
  width: number;
  maxLines?: number;
  characterSpacing?: number;
}

export interface FittedTextStyle extends TextStyle {
  minSize: number;
}

export type CourseTextParts = Pick<CertificatePdfData, 'courseTitle' | 'workspaceName'>;

export interface CertificateFonts {
  title: Buffer;
  body: Buffer;
  bodyBold: Buffer;
}

export interface CurveLayer {
  color: string;
  path: string;
}

export type MedalPoint = [number, number];

export interface CertificateFile {
  fileName: string;
  content: Buffer;
}

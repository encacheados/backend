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
  maxLines?: number;
}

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

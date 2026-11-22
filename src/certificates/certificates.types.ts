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

export interface CertificateFile {
  fileName: string;
  content: Buffer;
}

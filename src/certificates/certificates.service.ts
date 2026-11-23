import { Injectable, NotFoundException } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { pickUniqueFileNames, toSafeFileName } from './certificate-file-name';
import { renderCertificatePdf } from './certificate-pdf.renderer';
import { CertificateList, CertificateSummary } from './certificate.response';
import { CERTIFICATE_NOT_FOUND } from './certificates-api-errors';
import { CertificateFile, CertificatePdfData } from './certificates.types';

const CERTIFICATE_SUMMARY_SELECT = {
  id: true,
  courseId: true,
  courseTitle: true,
  issuedAt: true,
} satisfies Prisma.CertificateSelect;

const CERTIFICATE_PDF_SELECT = {
  id: true,
  workspaceId: true,
  holderName: true,
  courseTitle: true,
  issuedAt: true,
} satisfies Prisma.CertificateSelect;

type CertificatePdfRow = Prisma.CertificateGetPayload<{ select: typeof CERTIFICATE_PDF_SELECT }>;

type CertificateSummaryRow = Prisma.CertificateGetPayload<{
  select: typeof CERTIFICATE_SUMMARY_SELECT;
}>;

@Injectable()
export class CertificatesService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listForUser(userId: string, { skip, take }: PaginationQueryDto): Promise<CertificateList> {
    const where = { userId };
    const [rows, total] = await this.tenantPrisma.$transaction([
      this.tenantPrisma.certificate.findMany({
        where,
        select: CERTIFICATE_SUMMARY_SELECT,
        orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
      }),
      this.tenantPrisma.certificate.count({ where }),
    ]);
    return { certificates: rows.map((row) => this.buildSummary(row)), total };
  }

  private buildSummary(row: CertificateSummaryRow): CertificateSummary {
    return { ...row, fileName: toSafeFileName(row.courseTitle) };
  }

  async downloadForUser(userId: string, certificateId: string): Promise<CertificateFile> {
    const certificate = await this.findOwnCertificate(userId, certificateId);
    const workspaceName = await this.findWorkspaceName(certificate.workspaceId);
    return this.renderFile(certificate, workspaceName);
  }

  private async findOwnCertificate(userId: string, certificateId: string): Promise<CertificatePdfRow> {
    const certificate = await this.tenantPrisma.certificate.findFirst({
      where: { id: certificateId, userId },
      select: CERTIFICATE_PDF_SELECT,
    });
    if (!certificate) {
      throw new NotFoundException(CERTIFICATE_NOT_FOUND);
    }
    return certificate;
  }

  async downloadManyForUser(userId: string, certificateIds: string[]): Promise<CertificateFile[]> {
    const certificates = await this.findOwnCertificates(userId, certificateIds);
    this.ensureAllFound(certificates, certificateIds);
    const workspaceName = await this.findWorkspaceName(certificates[0].workspaceId);
    const files = await Promise.all(
      certificates.map((certificate) => this.renderFile(certificate, workspaceName)),
    );
    return this.numberRepeatedFileNames(files);
  }

  private findOwnCertificates(userId: string, certificateIds: string[]): Promise<CertificatePdfRow[]> {
    return this.tenantPrisma.certificate.findMany({
      where: { id: { in: certificateIds }, userId },
      select: CERTIFICATE_PDF_SELECT,
      orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }],
    });
  }

  private ensureAllFound(certificates: CertificatePdfRow[], certificateIds: string[]): void {
    if (certificates.length < certificateIds.length) {
      throw new NotFoundException(CERTIFICATE_NOT_FOUND);
    }
  }

  private numberRepeatedFileNames(files: CertificateFile[]): CertificateFile[] {
    const fileNames = pickUniqueFileNames(files.map(({ fileName }) => fileName));
    return files.map((file, index) => ({ ...file, fileName: fileNames[index] }));
  }

  private async findWorkspaceName(workspaceId: string): Promise<string> {
    const workspace = await this.tenantPrisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { name: true },
    });
    return workspace.name;
  }

  private async renderFile(certificate: CertificatePdfRow, workspaceName: string): Promise<CertificateFile> {
    const pdfData = this.buildPdfData(certificate, workspaceName);
    return {
      fileName: toSafeFileName(certificate.courseTitle),
      content: await renderCertificatePdf(pdfData),
    };
  }

  private buildPdfData(certificate: CertificatePdfRow, workspaceName: string): CertificatePdfData {
    return {
      certificateId: certificate.id,
      holderName: certificate.holderName,
      courseTitle: certificate.courseTitle,
      workspaceName,
      issuedAt: certificate.issuedAt,
    };
  }
}

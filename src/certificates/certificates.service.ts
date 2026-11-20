import { Injectable, NotFoundException } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { toSafeFileName } from './certificate-file-name';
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
    const pdfData = await this.buildPdfData(certificate);
    return {
      fileName: toSafeFileName(certificate.courseTitle),
      content: await renderCertificatePdf(pdfData),
    };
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

  private async buildPdfData({ id, workspaceId, ...texts }: CertificatePdfRow): Promise<CertificatePdfData> {
    const workspaceName = await this.findWorkspaceName(workspaceId);
    return { ...texts, certificateId: id, workspaceName };
  }

  private async findWorkspaceName(workspaceId: string): Promise<string> {
    const workspace = await this.tenantPrisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { name: true },
    });
    return workspace.name;
  }
}

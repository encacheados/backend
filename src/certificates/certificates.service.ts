import { Injectable } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { toSafeFileName } from './certificate-file-name';
import { CertificateList, CertificateSummary } from './certificate.response';

const CERTIFICATE_SUMMARY_SELECT = {
  id: true,
  courseId: true,
  courseTitle: true,
  issuedAt: true,
} satisfies Prisma.CertificateSelect;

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
}

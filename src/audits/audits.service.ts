import { Injectable, NotFoundException } from '@nestjs/common';
import { calculateProgressPercentage } from '../assignments/progress';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import {
  AuditCounts,
  AuditDetail,
  AuditList,
  AuditSummary,
  AuditTargetDetail,
} from './audit.response';
import { AUDIT_NOT_FOUND } from './audits-api-errors';

const AUDIT_SUMMARY_SELECT = {
  id: true,
  capturedAt: true,
  targets: { 
    select: { 
      teamId: true,
      teamName: true, 
      courseId: true, 
      courseTitle: true 
    } 
  },
} satisfies Prisma.ComplianceAuditSelect;

const AUDIT_DETAIL_SELECT = {
  id: true,
  capturedAt: true,
  uniqueMemberCount: true,
  targets: {
    select: {
      teamId: true,
      teamName: true,
      courseId: true,
      courseVersionId: true,
      courseTitle: true,
      dueAt: true,
      assigned: true,
      completedOnTime: true,
      completedLate: true,
      overdueIncomplete: true,
      inProgress: true,
    },
    orderBy: [{ teamName: 'asc' }, { courseTitle: 'asc' }],
  },
} satisfies Prisma.ComplianceAuditSelect;

type AuditSummaryRow = Prisma.ComplianceAuditGetPayload<{ select: typeof AUDIT_SUMMARY_SELECT }>;
type AuditDetailRow = Prisma.ComplianceAuditGetPayload<{ select: typeof AUDIT_DETAIL_SELECT }>;
type AuditTargetRow = AuditDetailRow['targets'][number];

const EMPTY_COUNTS: AuditCounts = {
  assigned: 0,
  completedOnTime: 0,
  completedLate: 0,
  overdueIncomplete: 0,
  active: 0,
};

@Injectable()
export class AuditsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listForAuditor(auditorId: string, { skip, take }: PaginationQueryDto): Promise<AuditList> {
    const where = { auditorId };
    const [rows, total] = await this.tenantPrisma.$transaction([
      this.tenantPrisma.complianceAudit.findMany({
        where,
        select: AUDIT_SUMMARY_SELECT,
        orderBy: [{ capturedAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
      }),
      this.tenantPrisma.complianceAudit.count({ where }),
    ]);
    return { audits: rows.map((row) => this.buildSummary(row)), total };
  }

  async findForAuditor(auditorId: string, auditId: string): Promise<AuditDetail> {
    const audit = await this.tenantPrisma.complianceAudit.findFirst({
      where: { id: auditId, auditorId },
      select: AUDIT_DETAIL_SELECT,
    });
    if (!audit) {
      throw new NotFoundException(AUDIT_NOT_FOUND);
    }
    return this.buildDetail(audit);
  }

  private buildSummary({ id, capturedAt, targets }: AuditSummaryRow): AuditSummary {
    return {
      id,
      capturedAt,
      courses: distinctSorted(
        targets.map(({ courseId, courseTitle }) => ({ id: courseId, title: courseTitle })),
        ({ title }) => title,
      ),
      teams: distinctSorted(
        targets.map(({ teamId, teamName }) => ({ id: teamId, name: teamName })),
        ({ name }) => name,
      ),
    };
  }

  private buildDetail({ id, capturedAt, uniqueMemberCount, targets }: AuditDetailRow): AuditDetail {
    const details = targets.map((target) => this.buildTargetDetail(target));
    const summary = details.map(({ summary }) => summary).reduce(addCounts, EMPTY_COUNTS);
    return {
      id,
      capturedAt,
      aggregate: { uniqueMemberCount, summary, compliancePercentage: compliancePercentage(summary) },
      targets: details,
    };
  }

  private buildTargetDetail(target: AuditTargetRow): AuditTargetDetail {
    const summary: AuditCounts = {
      assigned: target.assigned,
      completedOnTime: target.completedOnTime,
      completedLate: target.completedLate,
      overdueIncomplete: target.overdueIncomplete,
      active: target.inProgress,
    };
    return {
      team: { id: target.teamId, name: target.teamName },
      course: {
        id: target.courseId,
        title: target.courseTitle,
        courseVersionId: target.courseVersionId,
      },
      dueAt: target.dueAt,
      summary,
      compliancePercentage: compliancePercentage(summary),
    };
  }
}

function distinctSorted<T extends { id: string }>(items: T[], label: (item: T) => string): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return [...byId.values()].sort((a, b) => label(a).localeCompare(label(b)));
}

function addCounts(total: AuditCounts, counts: AuditCounts): AuditCounts {
  return {
    assigned: total.assigned + counts.assigned,
    completedOnTime: total.completedOnTime + counts.completedOnTime,
    completedLate: total.completedLate + counts.completedLate,
    overdueIncomplete: total.overdueIncomplete + counts.overdueIncomplete,
    active: total.active + counts.active,
  };
}

function compliancePercentage({ assigned, completedOnTime }: AuditCounts): number | null {
  return assigned === 0 ? null : calculateProgressPercentage(completedOnTime, assigned);
}

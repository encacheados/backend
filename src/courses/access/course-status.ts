import { Prisma, VersionStatus } from '../../generated/prisma/client';

const STATUS_PRIORITY = [VersionStatus.published, VersionStatus.draft, VersionStatus.retired];

export function effectiveStatus(versions: { status: VersionStatus }[]): VersionStatus {
  return STATUS_PRIORITY.find((candidate) =>
    versions.some((version) => version.status === candidate),
  )!;
}

export function effectiveStatusFilter(status: VersionStatus): Prisma.CourseWhereInput {
  const higherPriority = STATUS_PRIORITY.slice(0, STATUS_PRIORITY.indexOf(status));
  return { versions: { some: { status }, none: { status: { in: higherPriority } } } };
}

import { VersionStatus } from '../generated/prisma/client';

const STATUS_PRIORITY = [VersionStatus.published, VersionStatus.draft, VersionStatus.retired];

export function effectiveStatus(versions: { status: VersionStatus }[]): VersionStatus {
  const status = STATUS_PRIORITY.find((candidate) =>
    versions.some((version) => version.status === candidate),
  );
  return status ?? VersionStatus.draft;
}

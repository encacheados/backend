import { CanActivate, ForbiddenException, Injectable } from '@nestjs/common';
import { getTenantStore } from '../common/tenant/tenant-context';
import { UserRole } from '../generated/prisma/client';
import { AUDITOR_REQUIRED } from './audits-api-errors';

@Injectable()
export class WorkspaceAuditorGuard implements CanActivate {
  canActivate(): boolean {
    if (getTenantStore()?.role !== UserRole.auditor) {
      throw new ForbiddenException(AUDITOR_REQUIRED);
    }
    return true;
  }
}

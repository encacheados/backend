import { CanActivate, ForbiddenException, Injectable } from '@nestjs/common';
import { getTenantStore } from '../common/tenant/tenant-context';
import { UserRole } from '../generated/prisma/client';

// Requiere TenantGuard antes: ese ya validó la membresía activa y guardó el rol.
@Injectable()
export class WorkspaceAdminGuard implements CanActivate {
  canActivate(): boolean {
    if (getTenantStore()?.role !== UserRole.admin) {
      throw new ForbiddenException('Solo un administrador activo del workspace puede hacer esto');
    }
    return true;
  }
}

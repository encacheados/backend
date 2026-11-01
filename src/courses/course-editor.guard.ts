import { CanActivate, ForbiddenException, Injectable } from '@nestjs/common';
import { getTenantStore } from '../common/tenant/tenant-context';
import { UserRole } from '../generated/prisma/client';

const EDITOR_ROLES: ReadonlySet<UserRole> = new Set([UserRole.admin, UserRole.instructor]);

// Requiere TenantGuard antes: ese ya validó la membresía activa y guardó el rol.
@Injectable()
export class CourseEditorGuard implements CanActivate {
  canActivate(): boolean {
    const role = getTenantStore()?.role;
    if (!role || !EDITOR_ROLES.has(role)) {
      throw new ForbiddenException('Solo un administrador o instructor puede editar material');
    }
    return true;
  }
}

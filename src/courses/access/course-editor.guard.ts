import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { AuthenticatedRequest } from '../../auth/authenticated-user';
import { getTenantStore } from '../../common/tenant/tenant-context';
import { UserRole } from '../../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../../prisma/tenant-prisma';

export const NOT_ASSIGNED_INSTRUCTOR = 'Solo el instructor asignado puede editar este curso';

// Requiere TenantGuard antes: ese ya validó la membresía activa y guardó el rol.
@Injectable()
export class CourseEditorGuard implements CanActivate {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (getTenantStore()?.role !== UserRole.instructor) {
      throw new ForbiddenException(NOT_ASSIGNED_INSTRUCTOR);
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const courseId = request.params?.courseId;
    if (typeof courseId !== 'string' || !isUUID(courseId)) {
      throw new BadRequestException('Validation failed (uuid is expected)');
    }

    const course = await this.tenantPrisma.course.findUnique({
      where: { id: courseId },
      select: { instructorId: true },
    });
    if (!course) {
      throw new NotFoundException(`No existe un curso con id ${courseId} en este workspace`);
    }
    if (course.instructorId !== request.user.id) {
      throw new ForbiddenException(NOT_ASSIGNED_INSTRUCTOR);
    }
    return true;
  }
}

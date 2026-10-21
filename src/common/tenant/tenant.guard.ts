import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import { IS_PUBLIC_KEY } from '../../auth/public.decorator';
import type { AuthenticatedRequest } from '../../auth/authenticated-user';
import { UserStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SKIP_TENANT_KEY } from './skip-tenant.decorator';
import { getTenantStore } from './tenant-context';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.isSkipped(context)) return true;

    const store = getTenantStore();
    if (!store) throw new Error('TenantMiddleware no abrió el contexto de tenant');

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const workspaceId = this.resolveWorkspaceId(
      store.requestedWorkspaceId,
      request.params?.workspaceId,
    );

    const membership = await this.prisma.userWorkspace.findUnique({
      where: { userId_workspaceId: { userId: request.user.id, workspaceId } },
      select: { role: true, status: true },
    });
    if (membership?.status !== UserStatus.active) {
      throw new ForbiddenException('No eres miembro activo de este workspace');
    }

    store.workspaceId = workspaceId;
    store.role = membership.role;
    return true;
  }

  private isSkipped(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    return [IS_PUBLIC_KEY, SKIP_TENANT_KEY].some((key) =>
      this.reflector.getAllAndOverride<boolean>(key, targets),
    );
  }

  private resolveWorkspaceId(
    header: string | undefined,
    param: string | string[] | undefined,
  ): string {
    if (param !== undefined && (typeof param !== 'string' || !isUUID(param))) {
      throw new BadRequestException('workspaceId debe ser un UUID');
    }
    if (header && param && header !== param) {
      throw new BadRequestException('X-Workspace-Id no coincide con el workspace de la ruta');
    }

    const workspaceId = header ?? param;
    if (!workspaceId) throw new BadRequestException('Falta el header X-Workspace-Id');
    return workspaceId;
  }
}

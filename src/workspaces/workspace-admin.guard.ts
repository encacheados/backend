import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { AuthenticatedRequest } from '../auth/authenticated-user';
import { WorkspacesService } from './workspaces.service';

@Injectable()
export class WorkspaceAdminGuard implements CanActivate {
  constructor(private readonly workspacesService: WorkspacesService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const workspaceId = request.params.workspaceId;
    if (typeof workspaceId !== 'string' || !isUUID(workspaceId)) {
      throw new BadRequestException('workspaceId debe ser un UUID');
    }

    if (!(await this.workspacesService.isActiveAdmin(request.user.id, workspaceId))) {
      throw new ForbiddenException('Solo un administrador activo del workspace puede hacer esto');
    }
    return true;
  }
}

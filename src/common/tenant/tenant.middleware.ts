import { BadRequestException, Injectable, NestMiddleware } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { NextFunction, Request, Response } from 'express';
import { runWithTenantStore } from './tenant-context';

export const TENANT_HEADER = 'x-workspace-id';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    const header = req.headers[TENANT_HEADER];
    if (header !== undefined && (typeof header !== 'string' || !isUUID(header))) {
      throw new BadRequestException('X-Workspace-Id debe ser un UUID');
    }

    runWithTenantStore({ requestedWorkspaceId: header }, next);
  }
}

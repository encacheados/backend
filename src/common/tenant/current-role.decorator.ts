import { createParamDecorator } from '@nestjs/common';
import { UserRole } from '../../generated/prisma/client';
import { getTenantStore } from './tenant-context';

export function resolveCurrentRole(): UserRole {
  const role = getTenantStore()?.role;
  if (!role) {
    throw new Error('@CurrentRole() se usó en una ruta sin tenant validado');
  }
  return role;
}

export const CurrentRole = createParamDecorator(resolveCurrentRole);

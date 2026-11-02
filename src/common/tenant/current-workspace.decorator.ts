import { createParamDecorator } from '@nestjs/common';
import { getCurrentWorkspaceId } from './tenant-context';

export function resolveCurrentWorkspace(): string {
  const workspaceId = getCurrentWorkspaceId();
  if (!workspaceId) {
    throw new Error('@CurrentWorkspace() se usó en una ruta sin tenant validado');
  }
  return workspaceId;
}

export const CurrentWorkspace = createParamDecorator(resolveCurrentWorkspace);

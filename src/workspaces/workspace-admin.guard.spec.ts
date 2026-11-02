import { ForbiddenException } from '@nestjs/common';
import { TenantStore, runWithTenantStore } from '../common/tenant/tenant-context';
import { WorkspaceAdminGuard } from './workspace-admin.guard';

describe('WorkspaceAdminGuard', () => {
  const guard = new WorkspaceAdminGuard();

  function activate(store: TenantStore): boolean {
    return runWithTenantStore(store, () => guard.canActivate());
  }

  it('deja pasar a un administrador del workspace', () => {
    expect(activate({ workspaceId: 'ws-1', role: 'admin' })).toBe(true);
  });

  it.each(['instructor', 'collaborator'] as const)('responde 403 a un %s', (role) => {
    expect(() => activate({ workspaceId: 'ws-1', role })).toThrow(ForbiddenException);
  });

  it('responde 403 si TenantGuard no fijó el rol', () => {
    expect(() => activate({})).toThrow(ForbiddenException);
    expect(() => guard.canActivate()).toThrow(ForbiddenException);
  });
});

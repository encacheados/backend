import { ForbiddenException } from '@nestjs/common';
import { TenantStore, runWithTenantStore } from '../common/tenant/tenant-context';
import { WorkspaceAuditorGuard } from './workspace-auditor.guard';

describe('WorkspaceAuditorGuard', () => {
  const guard = new WorkspaceAuditorGuard();

  function activate(store: TenantStore): boolean {
    return runWithTenantStore(store, () => guard.canActivate());
  }

  it('deja pasar a un auditor del workspace', () => {
    expect(activate({ workspaceId: 'ws-1', role: 'auditor' })).toBe(true);
  });

  it.each(['admin', 'instructor', 'collaborator'] as const)('responde 403 a un %s', (role) => {
    expect(() => activate({ workspaceId: 'ws-1', role })).toThrow(ForbiddenException);
  });

  it('responde 403 si TenantGuard no fijó el rol', () => {
    expect(() => activate({})).toThrow(ForbiddenException);
    expect(() => guard.canActivate()).toThrow(ForbiddenException);
  });
});

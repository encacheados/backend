import { ForbiddenException } from '@nestjs/common';
import { TenantStore, runWithTenantStore } from '../common/tenant/tenant-context';
import { CourseEditorGuard } from './course-editor.guard';

describe('CourseEditorGuard', () => {
  const guard = new CourseEditorGuard();

  function activate(store: TenantStore): boolean {
    return runWithTenantStore(store, () => guard.canActivate());
  }

  it.each(['admin', 'instructor'] as const)('deja pasar a un %s', (role) => {
    expect(activate({ workspaceId: 'ws-1', role })).toBe(true);
  });

  it('responde 403 a un collaborator', () => {
    expect(() => activate({ workspaceId: 'ws-1', role: 'collaborator' })).toThrow(
      new ForbiddenException('Solo un administrador o instructor puede editar material'),
    );
  });

  it('responde 403 si TenantGuard no fijó el rol', () => {
    expect(() => activate({})).toThrow(ForbiddenException);
    expect(() => guard.canActivate()).toThrow(ForbiddenException);
  });
});

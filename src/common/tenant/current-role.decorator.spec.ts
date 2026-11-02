import { UserRole } from '../../generated/prisma/client';
import { resolveCurrentRole } from './current-role.decorator';
import { runWithTenantStore } from './tenant-context';

describe('CurrentRole', () => {
  it('devuelve el rol validado del request', () => {
    const role = runWithTenantStore(
      { workspaceId: 'ws-1', role: UserRole.instructor },
      resolveCurrentRole,
    );

    expect(role).toBe('instructor');
  });

  it('falla si el rol no fue validado', () => {
    expect(() => runWithTenantStore({ requestedWorkspaceId: 'ws-1' }, resolveCurrentRole)).toThrow(
      'sin tenant validado',
    );
  });
});

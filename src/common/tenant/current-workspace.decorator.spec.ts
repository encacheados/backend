import { resolveCurrentWorkspace } from './current-workspace.decorator';
import { runWithTenantStore } from './tenant-context';

describe('CurrentWorkspace', () => {
  it('devuelve el workspace validado del request', () => {
    const workspaceId = runWithTenantStore({ workspaceId: 'ws-1' }, resolveCurrentWorkspace);

    expect(workspaceId).toBe('ws-1');
  });

  it('falla si el workspace no fue validado', () => {
    expect(() =>
      runWithTenantStore({ requestedWorkspaceId: 'ws-1' }, resolveCurrentWorkspace),
    ).toThrow('sin tenant validado');
  });
});

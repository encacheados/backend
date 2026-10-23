import {
  TenantStore,
  getCurrentWorkspaceId,
  getTenantStore,
  runWithTenantStore,
} from './tenant-context';

describe('tenant-context', () => {
  it('no hay contexto fuera de runWithTenantStore', () => {
    expect(getTenantStore()).toBeUndefined();
    expect(getCurrentWorkspaceId()).toBeUndefined();
  });

  it('expone el store dentro del callback, también tras un await', async () => {
    const store: TenantStore = { requestedWorkspaceId: 'ws-1' };

    await runWithTenantStore(store, async () => {
      await Promise.resolve();
      expect(getTenantStore()).toBe(store);
      expect(getCurrentWorkspaceId()).toBeUndefined();

      store.workspaceId = 'ws-1';
      expect(getCurrentWorkspaceId()).toBe('ws-1');
    });
  });

  it('aísla los contextos de requests concurrentes', async () => {
    const read = (id: string) =>
      runWithTenantStore({ workspaceId: id }, async () => {
        await new Promise((resolve) => setImmediate(resolve));
        return getCurrentWorkspaceId();
      });

    await expect(Promise.all([read('a'), read('b')])).resolves.toEqual(['a', 'b']);
  });
});

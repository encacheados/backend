import { AsyncLocalStorage } from 'node:async_hooks';
import { UserRole } from '../../generated/prisma/client';

export interface TenantStore {
  requestedWorkspaceId?: string;
  workspaceId?: string;
  role?: UserRole;
}

const storage = new AsyncLocalStorage<TenantStore>();

export function runWithTenantStore<T>(store: TenantStore, callback: () => T): T {
  return storage.run(store, callback);
}

export function getTenantStore(): TenantStore | undefined {
  return storage.getStore();
}

export function getCurrentWorkspaceId(): string | undefined {
  return storage.getStore()?.workspaceId;
}

import { Prisma } from '../generated/prisma/client';
import type { ObjectMetadata } from '../storage/storage.service';

export const FILE_SELECT = {
  id: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  storagePath: true,
} satisfies Prisma.ResourceSelect;

export type StoredFile = Prisma.ResourceGetPayload<{ select: typeof FILE_SELECT }>;

export interface ModuleFileTarget {
  workspaceId: string;
  courseId: string;
  moduleId: string;
}

export interface UploadConfirmation {
  target: ModuleFileTarget;
  userId: string;
  pending: StoredFile;
  replaced: StoredFile[];
  metadata: ObjectMetadata;
}

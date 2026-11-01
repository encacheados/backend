import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EntityType, Prisma, ResourceStatus, VersionStatus } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import {
  MS_PER_SECOND,
  StorageService,
  UPLOAD_URL_EXPIRATION,
  UploadUrl,
} from '../storage/storage.service';
import { CreateResourceDto } from './dto/create-resource.dto';
import { assertAllowedUpload, assertUploadMatches, normalizeFileName } from './upload-rules';

const FILE_SELECT = {
  id: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  storagePath: true,
} satisfies Prisma.ResourceSelect;

export type StoredFile = Prisma.ResourceGetPayload<{ select: typeof FILE_SELECT }>;

export interface FileResponse {
  name: string;
  mimeType: string;
  size: number;
  url: string;
}

export interface UploadRequestResponse {
  upload: UploadUrl;
}

@Injectable()
export class ResourcesService {
  constructor(
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly storage: StorageService,
  ) {}

  async requestUpload(
    workspaceId: string,
    userId: string,
    courseId: string,
    moduleId: string,
    dto: CreateResourceDto,
  ): Promise<UploadRequestResponse> {
    assertAllowedUpload(dto);
    const module = await this.findModule(workspaceId, courseId, moduleId);
    if (module.courseVersion.status !== VersionStatus.draft) {
      throw new ConflictException('Solo se puede cambiar el material de versiones en borrador');
    }
    await this.removeExpiredUploads(moduleId);

    const id = randomUUID();
    const storagePath = `workspaces/${workspaceId}/resources/${id}`;
    await this.tenantPrisma.resource.create({
      data: {
        id,
        moduleId,
        storagePath,
        originalName: normalizeFileName(dto.fileName),
        mimeType: dto.mimeType,
        sizeBytes: dto.sizeBytes,
        uploadedBy: userId,
        status: ResourceStatus.pending,
      },
    });
    return { upload: await this.storage.getUploadUrl(storagePath, dto.mimeType) };
  }

  async confirmUpload(
    workspaceId: string,
    userId: string,
    courseId: string,
    moduleId: string,
  ): Promise<FileResponse> {
    await this.findModule(workspaceId, courseId, moduleId);
    const pending = await this.tenantPrisma.resource.findFirst({
      where: { moduleId, status: ResourceStatus.pending },
      orderBy: { createdAt: 'desc' },
      select: FILE_SELECT,
    });
    if (!pending) {
      const current = await this.findReadyFile(moduleId);
      if (current) return this.toFileResponse(current);
      throw new ConflictException('No hay una subida pendiente para este módulo');
    }

    const metadata = await this.storage.getMetadata(pending.storagePath);
    if (!metadata) {
      throw new ConflictException('El archivo todavía no se ha subido');
    }
    try {
      assertUploadMatches(metadata, pending);
    } catch (error) {
      await this.removeFiles([pending]);
      throw error;
    }

    const replaced = await this.tenantPrisma.resource.findMany({
      where: { moduleId, id: { not: pending.id } },
      select: FILE_SELECT,
    });
    await this.tenantPrisma.$transaction(async (tx) => {
      await tx.resource.deleteMany({ where: { id: { in: replaced.map(({ id }) => id) } } });
      await tx.resource.update({
        where: { id: pending.id },
        data: {
          status: ResourceStatus.ready,
          contentHash: metadata.md5 ? new Uint8Array(metadata.md5) : null,
        },
      });
      await tx.auditEvent.create({
        data: {
          workspaceId,
          authorUserId: userId,
          entityType: EntityType.module,
          entityId: moduleId,
          description: `Archivo "${pending.originalName}" subido al módulo`,
        },
      });
    });
    await this.deleteObjects(replaced);

    return this.toFileResponse(pending);
  }

  async getModuleFile(moduleId: string): Promise<FileResponse | null> {
    const file = await this.findReadyFile(moduleId);
    return file ? this.toFileResponse(file) : null;
  }

  async toFileResponse(file: StoredFile): Promise<FileResponse> {
    const { url } = await this.storage.getDownloadUrl(file.storagePath, file.originalName);
    return { name: file.originalName, mimeType: file.mimeType, size: file.sizeBytes, url };
  }

  async deleteByModule(moduleId: string): Promise<void> {
    const files = await this.tenantPrisma.resource.findMany({
      where: { moduleId },
      select: FILE_SELECT,
    });
    await this.removeFiles(files);
  }

  private findReadyFile(moduleId: string): Promise<StoredFile | null> {
    return this.tenantPrisma.resource.findFirst({
      where: { moduleId, status: ResourceStatus.ready },
      select: FILE_SELECT,
    });
  }

  private async findModule(workspaceId: string, courseId: string, moduleId: string) {
    const module = await this.tenantPrisma.module.findFirst({
      where: { id: moduleId, courseVersion: { courseId, course: { workspaceId } } },
      select: { id: true, courseVersion: { select: { status: true } } },
    });
    if (!module) {
      throw new NotFoundException(`No existe un módulo con id ${moduleId} en este curso`);
    }
    return module;
  }

  private async removeExpiredUploads(moduleId: string): Promise<void> {
    const expiredBefore = new Date(Date.now() - UPLOAD_URL_EXPIRATION * MS_PER_SECOND);
    const expired = await this.tenantPrisma.resource.findMany({
      where: { moduleId, status: ResourceStatus.pending, createdAt: { lt: expiredBefore } },
      select: FILE_SELECT,
    });
    if (expired.length > 0) {
      await this.removeFiles(expired);
    }
  }

  private async removeFiles(files: StoredFile[]): Promise<void> {
    await this.tenantPrisma.resource.deleteMany({
      where: { id: { in: files.map(({ id }) => id) } },
    });
    await this.deleteObjects(files);
  }

  private async deleteObjects(files: StoredFile[]): Promise<void> {
    await Promise.all(files.map(({ storagePath }) => this.storage.delete(storagePath)));
  }
}

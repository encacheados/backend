import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EntityType, Prisma, ResourceStatus, VersionStatus } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { isPreviewable } from '../storage/preview-types';
import {
  MS_PER_SECOND,
  ObjectMetadata,
  StorageService,
  UPLOAD_URL_EXPIRATION,
} from '../storage/storage.service';
import { CreateResourceDto } from './dto/create-resource.dto';
import { FileResponse, UploadRequestResponse } from './resource.response';
import {
  FILE_SELECT,
  ModuleFileTarget,
  StoredFile,
  UploadConfirmation,
} from './resources.types';
import { assertAllowedUpload, assertUploadMatches, normalizeFileName } from './upload-rules';
import { recordAudit } from '../common/audit-events/record-audit';

@Injectable()
export class ResourcesService {
  constructor(
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly storage: StorageService,
  ) {}

  async requestUpload(
    target: ModuleFileTarget,
    userId: string,
    dto: CreateResourceDto,
  ): Promise<UploadRequestResponse> {
    assertAllowedUpload(dto);
    await this.ensureDraftModule(target);
    await this.removeExpiredUploads(target.moduleId);
    const storagePath = await this.createPendingFile(target, userId, dto);
    return { upload: await this.storage.getUploadUrl(storagePath, dto.mimeType) };
  }

  private async ensureDraftModule(target: ModuleFileTarget): Promise<void> {
    const module = await this.findModule(target);
    if (module.courseVersion.status !== VersionStatus.draft) {
      throw new ConflictException('Solo se puede cambiar el material de versiones en borrador');
    }
  }

  private async removeExpiredUploads(moduleId: string): Promise<void> {
    const expired = await this.findExpiredUploads(moduleId);
    if (expired.length > 0) {
      await this.removeFiles(expired);
    }
  }

  private findExpiredUploads(moduleId: string): Promise<StoredFile[]> {
    const expiredBefore = new Date(Date.now() - UPLOAD_URL_EXPIRATION * MS_PER_SECOND);
    return this.tenantPrisma.resource.findMany({
      where: { moduleId, status: ResourceStatus.pending, createdAt: { lt: expiredBefore } },
      select: FILE_SELECT,
    });
  }

  private async createPendingFile(
    { workspaceId, moduleId }: ModuleFileTarget,
    userId: string,
    dto: CreateResourceDto,
  ): Promise<string> {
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
    return storagePath;
  }

  async confirmUpload(target: ModuleFileTarget, userId: string): Promise<FileResponse> {
    await this.findModule(target);
    const pending = await this.findPendingFile(target.moduleId);
    if (!pending) return this.buildCurrentFileResponse(target.moduleId);

    const metadata = await this.findUploadedMetadata(pending);
    await this.ensureUploadMatches(metadata, pending);
    const replaced = await this.findReplacedFiles(target.moduleId, pending.id);
    await this.publishUpload({ target, userId, pending, replaced, metadata });
    await this.deleteObjects(replaced);
    return this.buildFileResponse(pending);
  }

  private findPendingFile(moduleId: string): Promise<StoredFile | null> {
    return this.tenantPrisma.resource.findFirst({
      where: { moduleId, status: ResourceStatus.pending },
      orderBy: { createdAt: 'desc' },
      select: FILE_SELECT,
    });
  }

  private async buildCurrentFileResponse(moduleId: string): Promise<FileResponse> {
    const current = await this.findReadyFile(moduleId);
    if (!current) {
      throw new ConflictException('No hay una subida pendiente para este módulo');
    }
    return this.buildFileResponse(current);
  }

  private async findUploadedMetadata(pending: StoredFile): Promise<ObjectMetadata> {
    const metadata = await this.storage.getMetadata(pending.storagePath);
    if (!metadata) {
      throw new ConflictException('El archivo todavía no se ha subido');
    }
    return metadata;
  }

  private async ensureUploadMatches(metadata: ObjectMetadata, pending: StoredFile): Promise<void> {
    try {
      assertUploadMatches(metadata, pending);
    } catch (error) {
      await this.removeFiles([pending]);
      throw error;
    }
  }

  private findReplacedFiles(moduleId: string, pendingId: string): Promise<StoredFile[]> {
    return this.tenantPrisma.resource.findMany({
      where: { moduleId, id: { not: pendingId } },
      select: FILE_SELECT,
    });
  }

  private async publishUpload(confirmation: UploadConfirmation): Promise<void> {
    await this.tenantPrisma.$transaction(async (tx) => {
      await this.deleteReplacedRows(tx, confirmation.replaced);
      await this.markFileReady(tx, confirmation);
      await this.recordUploadAudit(tx, confirmation);
    });
  }

  private async deleteReplacedRows(
    tx: Prisma.TransactionClient,
    replaced: StoredFile[],
  ): Promise<void> {
    await tx.resource.deleteMany({ where: { id: { in: replaced.map(({ id }) => id) } } });
  }

  private async markFileReady(
    tx: Prisma.TransactionClient,
    { pending, metadata }: UploadConfirmation,
  ): Promise<void> {
    await tx.resource.update({
      where: { id: pending.id },
      data: {
        status: ResourceStatus.ready,
        contentHash: metadata.md5 ? new Uint8Array(metadata.md5) : null,
      },
    });
  }

  private async recordUploadAudit(
    tx: Prisma.TransactionClient,
    { target, userId, pending }: UploadConfirmation,
  ): Promise<void> {
    await recordAudit(tx, {
      workspaceId: target.workspaceId,
      authorUserId: userId,
      entityType: EntityType.module,
      entityId: target.moduleId,
      description: `Archivo "${pending.originalName}" subido al módulo`,
    });
  }

  async getModuleFile(moduleId: string): Promise<FileResponse | null> {
    const file = await this.findReadyFile(moduleId);
    return file ? this.buildFileResponse(file) : null;
  }

  private findReadyFile(moduleId: string): Promise<StoredFile | null> {
    return this.tenantPrisma.resource.findFirst({
      where: { moduleId, status: ResourceStatus.ready },
      select: FILE_SELECT,
    });
  }

  private async buildFileResponse(file: StoredFile): Promise<FileResponse> {
    const [{ url }, previewUrl] = await Promise.all([
      this.storage.getDownloadUrl(file.storagePath, file.originalName),
      this.getPreviewUrl(file),
    ]);
    return {
      name: file.originalName,
      mimeType: file.mimeType,
      size: file.sizeBytes,
      url,
      previewUrl,
    };
  }

  private async getPreviewUrl(file: StoredFile): Promise<string | null> {
    if (!isPreviewable(file.mimeType)) return null;
    const { url } = await this.storage.getDownloadUrl(
      file.storagePath,
      file.originalName,
      'inline',
    );
    return url;
  }

  async deleteByModule(moduleId: string): Promise<void> {
    const files = await this.findModuleFiles(moduleId);
    await this.removeFiles(files);
  }

  private findModuleFiles(moduleId: string): Promise<StoredFile[]> {
    return this.tenantPrisma.resource.findMany({
      where: { moduleId },
      select: FILE_SELECT,
    });
  }

  private async findModule({ workspaceId, courseId, moduleId }: ModuleFileTarget) {
    const module = await this.tenantPrisma.module.findFirst({
      where: { id: moduleId, courseVersion: { courseId, course: { workspaceId } } },
      select: { id: true, courseVersion: { select: { status: true } } },
    });
    if (!module) {
      throw new NotFoundException(`No existe un módulo con id ${moduleId} en este curso`);
    }
    return module;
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

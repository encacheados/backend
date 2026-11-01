import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  EntityType,
  Prisma,
  ResourceStatus,
  VersionStatus,
} from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { DownloadUrl, StorageService, UploadUrl } from '../storage/storage.service';
import { CreateResourceDto } from './dto/create-resource.dto';
import { assertAllowedUpload, assertUploadMatches, normalizeFileName } from './upload-rules';

const RESOURCE_SELECT = {
  id: true,
  moduleId: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  status: true,
  createdAt: true,
} satisfies Prisma.ResourceSelect;

const RESOURCE_WITH_PATH_SELECT = {
  ...RESOURCE_SELECT,
  storagePath: true,
} satisfies Prisma.ResourceSelect;

export type ResourceResponse = Prisma.ResourceGetPayload<{ select: typeof RESOURCE_SELECT }>;
type ResourceWithPath = Prisma.ResourceGetPayload<{ select: typeof RESOURCE_WITH_PATH_SELECT }>;

export interface UploadRequestResponse {
  resource: ResourceResponse;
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
    moduleId: string,
    dto: CreateResourceDto,
  ): Promise<UploadRequestResponse> {
    assertAllowedUpload(dto);
    const module = await this.findModule(workspaceId, moduleId);
    if (module.courseVersion.status !== VersionStatus.draft) {
      throw new ConflictException('Solo se puede agregar material a versiones en borrador');
    }

    const id = randomUUID();
    const storagePath = `workspaces/${workspaceId}/resources/${id}`;
    const resource = await this.tenantPrisma.resource.create({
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
      select: RESOURCE_SELECT,
    });
    const upload = await this.storage.getUploadUrl(storagePath, dto.mimeType);
    return { resource, upload };
  }

  async confirmUpload(
    workspaceId: string,
    userId: string,
    resourceId: string,
  ): Promise<ResourceResponse> {
    const { storagePath, ...resource } = await this.findResource(workspaceId, resourceId);
    if (resource.status === ResourceStatus.ready) return resource;

    const metadata = await this.storage.getMetadata(storagePath);
    if (!metadata) {
      throw new ConflictException('El archivo todavía no se ha subido');
    }

    try {
      assertUploadMatches(metadata, resource);
    } catch (error) {
      await this.storage.delete(storagePath);
      await this.tenantPrisma.resource.delete({ where: { id: resource.id } });
      throw error;
    }

    return this.tenantPrisma.$transaction(async (tx) => {
      const ready = await tx.resource.update({
        where: { id: resource.id },
        data: {
          status: ResourceStatus.ready,
          contentHash: metadata.md5 ? new Uint8Array(metadata.md5) : null,
        },
        select: RESOURCE_SELECT,
      });
      await tx.auditEvent.create({
        data: {
          workspaceId,
          authorUserId: userId,
          entityType: EntityType.module,
          entityId: ready.moduleId,
          description: `Recurso "${ready.originalName}" subido`,
        },
      });
      return ready;
    });
  }

  async listByModule(workspaceId: string, moduleId: string): Promise<ResourceResponse[]> {
    await this.findModule(workspaceId, moduleId);
    return this.tenantPrisma.resource.findMany({
      where: { moduleId, status: ResourceStatus.ready },
      orderBy: { createdAt: 'asc' },
      select: RESOURCE_SELECT,
    });
  }

  async getDownloadUrl(workspaceId: string, resourceId: string): Promise<DownloadUrl> {
    const resource = await this.findResource(workspaceId, resourceId);
    if (resource.status !== ResourceStatus.ready) {
      throw this.resourceNotFound(resourceId);
    }
    return this.storage.getDownloadUrl(resource.storagePath, resource.originalName);
  }

  private async findModule(workspaceId: string, moduleId: string) {
    const module = await this.tenantPrisma.module.findFirst({
      where: { id: moduleId, courseVersion: { course: { workspaceId } } },
      select: { id: true, courseVersion: { select: { status: true } } },
    });
    if (!module) {
      throw new NotFoundException(`No existe un módulo con id ${moduleId}`);
    }
    return module;
  }

  private async findResource(workspaceId: string, resourceId: string): Promise<ResourceWithPath> {
    const resource = await this.tenantPrisma.resource.findFirst({
      where: { id: resourceId, module: { courseVersion: { course: { workspaceId } } } },
      select: RESOURCE_WITH_PATH_SELECT,
    });
    if (!resource) {
      throw this.resourceNotFound(resourceId);
    }
    return resource;
  }

  private resourceNotFound(resourceId: string): NotFoundException {
    return new NotFoundException(`No existe un recurso con id ${resourceId}`);
  }
}

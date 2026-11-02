import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityType, Prisma, UserRole } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { FileResponse, ResourcesService } from '../resources/resources.service';
import { CourseAccessService } from './course-access.service';
import { nextPosition, recordAudit, withConcurrentChange } from './course-content';
import { ModuleNameDto } from './dto/module-name.dto';

const MODULE_SELECT = { id: true, title: true, position: true } satisfies Prisma.ModuleSelect;

type StoredModule = Prisma.ModuleGetPayload<{ select: typeof MODULE_SELECT }>;

export interface ModuleResponse {
  id: string;
  courseId: string;
  name: string;
  position: number;
  file: FileResponse | null;
}

@Injectable()
export class CourseModulesService {
  constructor(
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly courseAccess: CourseAccessService,
    private readonly resources: ResourcesService,
  ) {}

  async list(courseId: string, userId: string, role: UserRole): Promise<ModuleResponse[]> {
    const { version } = await this.courseAccess.resolveReadable(courseId, userId, role);
    const modules = await this.tenantPrisma.module.findMany({
      where: { courseVersionId: version.id },
      orderBy: { position: 'asc' },
      select: MODULE_SELECT,
    });
    return Promise.all(modules.map((module) => this.toResponse(module, courseId)));
  }

  async create(
    workspaceId: string,
    userId: string,
    courseId: string,
    { name }: ModuleNameDto,
  ): Promise<ModuleResponse> {
    const draft = await this.courseAccess.findDraft(workspaceId, courseId);

    const module = await withConcurrentChange(() =>
      this.tenantPrisma.$transaction(async (tx) => {
        const { _max } = await tx.module.aggregate({
          where: { courseVersionId: draft.id },
          _max: { position: true },
        });
        const created = await tx.module.create({
          data: { courseVersionId: draft.id, title: name, position: nextPosition(_max.position) },
          select: MODULE_SELECT,
        });
        await this.audit(tx, workspaceId, userId, created.id, `Módulo "${name}" creado`);
        return created;
      }),
    );

    return { ...this.toBaseResponse(module, courseId), file: null };
  }

  async rename(
    workspaceId: string,
    userId: string,
    courseId: string,
    moduleId: string,
    { name }: ModuleNameDto,
  ): Promise<ModuleResponse> {
    const module = await this.findDraftModule(workspaceId, courseId, moduleId);

    const renamed = await this.tenantPrisma.$transaction(async (tx) => {
      const updated = await tx.module.update({
        where: { id: module.id },
        data: { title: name },
        select: MODULE_SELECT,
      });
      await this.audit(tx, workspaceId, userId, module.id, `Módulo "${module.title}" renombrado a "${name}"`);
      return updated;
    });

    return this.toResponse(renamed, courseId);
  }

  async remove(workspaceId: string, userId: string, courseId: string, moduleId: string): Promise<void> {
    const module = await this.findDraftModule(workspaceId, courseId, moduleId);

    await this.resources.deleteByModule(module.id);
    await this.tenantPrisma.$transaction(async (tx) => {
      await tx.module.delete({ where: { id: module.id } });
      await this.audit(tx, workspaceId, userId, module.id, `Módulo "${module.title}" eliminado`);
    });
  }

  private async findDraftModule(
    workspaceId: string,
    courseId: string,
    moduleId: string,
  ): Promise<StoredModule> {
    const draft = await this.courseAccess.findDraft(workspaceId, courseId);
    const module = await this.tenantPrisma.module.findFirst({
      where: { id: moduleId, courseVersionId: draft.id },
      select: MODULE_SELECT,
    });
    if (!module) {
      throw new NotFoundException(`No existe un módulo con id ${moduleId} en este curso`);
    }
    return module;
  }

  private async toResponse(module: StoredModule, courseId: string): Promise<ModuleResponse> {
    const file = await this.resources.getModuleFile(module.id);
    return { ...this.toBaseResponse(module, courseId), file };
  }

  private toBaseResponse({ id, title, position }: StoredModule, courseId: string) {
    return { id, courseId, name: title, position };
  }

  private audit(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
    moduleId: string,
    description: string,
  ): Promise<void> {
    return recordAudit(tx, {
      workspaceId,
      authorUserId: userId,
      entityType: EntityType.module,
      entityId: moduleId,
      description,
    });
  }
}

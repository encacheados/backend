import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma, User } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError, violatedConstraint } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const SALT_ROUNDS = 12;

// pass_hash nunca sale del servicio.
const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  rut: true,
} satisfies Prisma.UserSelect;

export type UserResponse = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

export type UserCredentials = Pick<User, 'id' | 'passHash'>;

export interface UserList {
  items: UserResponse[];
  total: number;
}

// Índices únicos de users (ver migración init) y el campo que protegen.
const UNIQUE_FIELDS: Record<string, string> = {
  users_email_unique_idx: 'email',
  users_rut_key: 'rut',
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    dto: CreateUserDto,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<UserResponse> {
    const { password, ...data } = dto;
    try {
      const passHash = await bcrypt.hash(password, SALT_ROUNDS);
      return await db.user.create({
        data: { ...data, passHash},
        select: USER_SELECT,
      });
    } catch (error) {
      throw this.translateError(error);
    }
  }

  async findOrCreate(
    dto: CreateUserDto,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<UserResponse> {
    const existing = await db.user.findUnique({ where: { email: dto.email }, select: USER_SELECT });
    if (!existing) return this.create(dto, db);
    if (existing.rut !== dto.rut) {
      throw new ConflictException('El rut no coincide con el del usuario registrado con ese email');
    }
    return existing;
  }

  findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true, passHash: true },
    });
  }

  async findAll({ skip, take }: ListUsersQueryDto): Promise<UserList> {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        skip,
        take,
        orderBy: [{ name: 'asc' }],
        select: USER_SELECT,
      }),
      this.prisma.user.count(),
    ]);
    return { items, total };
  }

  findById(id: string): Promise<UserResponse | null> {
    return this.prisma.user.findUnique({ where: { id }, select: USER_SELECT });
  }

  async findOneById(id: string): Promise<UserResponse> {
    const user = await this.findById(id);
    if (!user) throw this.notFound(id);
    return user;
  }

  async update(id: string, dto: UpdateUserDto): Promise<UserResponse> {
    const { password, ...data } = dto;
    try {
      return await this.prisma.user.update({
        where: { id },
        data: password ? { ...data, passHash: await bcrypt.hash(password, SALT_ROUNDS) } : data,
        select: USER_SELECT,
      });
    } catch (error) {
      throw this.translateError(error, id);
    }
  }

  // Borrado físico: la FK de users_workspaces es Restrict, así que falla si tiene membresías.
  async remove(id: string): Promise<void> {
    try {
      await this.prisma.user.delete({ where: { id } });
    } catch (error) {
      throw this.translateError(error, id);
    }
  }

  private translateError(error: unknown, id?: string): unknown {
    if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
      const field = UNIQUE_FIELDS[violatedConstraint(error) ?? ''];
      return new ConflictException(
        field ? `Ya existe un usuario con ese ${field}` : 'El usuario ya existe',
      );
    }
    if (isPrismaError(error, PrismaErrorCode.RecordNotFound) && id) {
      return this.notFound(id);
    }
    if (isPrismaError(error, PrismaErrorCode.ForeignKeyConstraint)) {
      return new ConflictException(
        'No se puede eliminar un usuario que pertenece a algún workspace',
      );
    }
    return error;
  }

  private notFound(id: string): NotFoundException {
    return new NotFoundException(`No existe un usuario con id ${id}`);
  }
}

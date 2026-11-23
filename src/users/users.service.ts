import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma, User } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError, violatedConstraint } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponse } from './user.response';

const SALT_ROUNDS = 12;

// pass_hash nunca sale del servicio.
const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  rut: true,
} satisfies Prisma.UserSelect;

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

  findByRut(
    rut: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<UserResponse | null> {
    return db.user.findUnique({ where: { rut }, select: USER_SELECT });
  }

  findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true, passHash: true },
    });
  }

  async findAll({ skip, take }: PaginationQueryDto): Promise<UserList> {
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
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException('Envía al menos un campo para actualizar');
    }
    try {
      return await this.prisma.user.update({ where: { id }, data: dto, select: USER_SELECT });
    } catch (error) {
      throw this.translateError(error, id);
    }
  }

  async changePassword(
    id: string,
    { currentPassword, newPassword }: ChangePasswordDto,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { passHash: true } });
    if (!user) throw this.notFound(id);
    if (!(await bcrypt.compare(currentPassword, user.passHash))) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }
    await this.prisma.user.update({
      where: { id },
      data: { passHash: await bcrypt.hash(newPassword, SALT_ROUNDS) },
    });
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

import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

jest.mock('bcrypt');

// Reproduce la forma en que el adapter de pg reporta los errores (ver prisma-errors.ts).
function prismaError(code: string, index?: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', {
    code,
    clientVersion: 'test',
    meta: index ? { driverAdapterError: { cause: { constraint: { index } } } } : undefined,
  });
}

describe('UsersService', () => {
  let service: UsersService;
  const prisma = {
    user: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const id = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const user = { id, name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' };
  const dto = { name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5', password: 'secreto123' };

  beforeEach(async () => {
    jest.resetAllMocks();
    (bcrypt.hash as jest.Mock).mockResolvedValue('hash');
    const moduleRef = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(UsersService);
  });

  describe('create', () => {
    it('guarda el hash de la contraseña y no la contraseña en texto plano', async () => {
      prisma.user.create.mockResolvedValue(user);

      await expect(service.create(dto)).resolves.toEqual(user);
      expect(bcrypt.hash).toHaveBeenCalledWith('secreto123', expect.any(Number));
      const { data, select } = prisma.user.create.mock.calls[0][0];
      expect(data).toEqual({ name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5', passHash: 'hash' });
      expect(select).not.toHaveProperty('passHash');
    });

    it('responde 409 indicando el campo cuando el email ya existe', async () => {
      prisma.user.create.mockRejectedValue(prismaError('P2002', 'users_email_unique_idx'));

      await expect(service.create(dto)).rejects.toThrow(
        new ConflictException('Ya existe un usuario con ese email'),
      );
    });

    it('responde 409 indicando el campo cuando el rut ya existe', async () => {
      prisma.user.create.mockRejectedValue(prismaError('P2002', 'users_rut_key'));

      await expect(service.create(dto)).rejects.toThrow(
        new ConflictException('Ya existe un usuario con ese rut'),
      );
    });

    it('responde 409 genérico si el error no indica el índice violado', async () => {
      prisma.user.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.create(dto)).rejects.toThrow(
        new ConflictException('El usuario ya existe'),
      );
    });

    it('responde 409 genérico si el índice violado no es de un campo conocido', async () => {
      prisma.user.create.mockRejectedValue(prismaError('P2002', 'users_otro_idx'));

      await expect(service.create(dto)).rejects.toThrow(
        new ConflictException('El usuario ya existe'),
      );
    });

    it('propaga los errores que no reconoce', async () => {
      const error = new Error('conexión caída');
      prisma.user.create.mockRejectedValue(error);

      await expect(service.create(dto)).rejects.toBe(error);
    });
  });

  describe('findOrCreate', () => {
    it('crea el usuario si el email no está registrado', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue(user);

      await expect(service.findOrCreate(dto)).resolves.toEqual(user);
      expect(prisma.user.create).toHaveBeenCalled();
    });

    it('devuelve el usuario existente sin crearlo ni cambiar su contraseña', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(service.findOrCreate({ ...dto, name: 'Otro nombre' })).resolves.toEqual(user);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(bcrypt.hash).not.toHaveBeenCalled();
    });

    it('responde 409 si el email existe con otro rut', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, rut: '11111111-1' });

      await expect(service.findOrCreate(dto)).rejects.toThrow(
        new ConflictException('El rut no coincide con el del usuario registrado con ese email'),
      );
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('usa el cliente de la transacción recibida', async () => {
      const tx = { user: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() } };
      tx.user.create.mockResolvedValue(user);

      await service.findOrCreate(dto, tx as unknown as Prisma.TransactionClient);
      expect(tx.user.create).toHaveBeenCalled();
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('findCredentialsByEmail', () => {
    it('selecciona solo el id y el hash de la contraseña', async () => {
      prisma.user.findUnique.mockResolvedValue({ id, passHash: 'hash' });

      await expect(service.findCredentialsByEmail('ana@mail.cl')).resolves.toEqual({
        id,
        passHash: 'hash',
      });
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'ana@mail.cl' },
        select: { id: true, passHash: true },
      });
    });
  });

  describe('findAll', () => {
    it('devuelve la página pedida junto al total', async () => {
      prisma.user.findMany.mockReturnValue('findMany');
      prisma.user.count.mockReturnValue('count');
      prisma.$transaction.mockResolvedValue([[user], 1]);

      await expect(service.findAll({ skip: 10, take: 5 })).resolves.toEqual({
        items: [user],
        total: 1,
      });
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 10, take: 5 }),
      );
      expect(prisma.$transaction).toHaveBeenCalledWith(['findMany', 'count']);
    });
  });

  describe('findById', () => {
    it('devuelve null si no existe en vez de lanzar un error', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.findById(id)).resolves.toBeNull();
    });
  });

  describe('findOneById', () => {
    it('devuelve el usuario si existe', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(service.findOneById(id)).resolves.toEqual(user);
    });

    it('responde 404 si no existe', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.findOneById(id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update', () => {
    it('no toca la contraseña si no viene en el DTO', async () => {
      prisma.user.update.mockResolvedValue({ ...user, name: 'Ana María' });

      await service.update(id, { name: 'Ana María' });
      expect(bcrypt.hash).not.toHaveBeenCalled();
      expect(prisma.user.update.mock.calls[0][0].data).toEqual({ name: 'Ana María' });
    });

    it('re-hashea la contraseña si viene en el DTO', async () => {
      prisma.user.update.mockResolvedValue(user);

      await service.update(id, { password: 'nuevaClave1' });
      expect(bcrypt.hash).toHaveBeenCalledWith('nuevaClave1', expect.any(Number));
      expect(prisma.user.update.mock.calls[0][0].data).toEqual({ passHash: 'hash' });
    });

    it('responde 404 si el usuario no existe', async () => {
      prisma.user.update.mockRejectedValue(prismaError('P2025'));

      await expect(service.update(id, { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('responde 409 si el nuevo email ya está en uso', async () => {
      prisma.user.update.mockRejectedValue(prismaError('P2002', 'users_email_unique_idx'));

      await expect(service.update(id, { email: 'otro@mail.cl' })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('remove', () => {
    it('elimina el usuario', async () => {
      prisma.user.delete.mockResolvedValue(user);

      await expect(service.remove(id)).resolves.toBeUndefined();
      expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id } });
    });

    it('responde 404 si el usuario no existe', async () => {
      prisma.user.delete.mockRejectedValue(prismaError('P2025'));

      await expect(service.remove(id)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('responde 409 si el usuario pertenece a algún workspace', async () => {
      prisma.user.delete.mockRejectedValue(prismaError('P2003'));

      await expect(service.remove(id)).rejects.toThrow(
        new ConflictException('No se puede eliminar un usuario que pertenece a algún workspace'),
      );
    });
  });
});

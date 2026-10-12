import { Test } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('UsersController', () => {
  let controller: UsersController;
  const service = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOneById: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  const id = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const user = { id, name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: service }],
    }).compile();
    controller = moduleRef.get(UsersController);
  });

  it('crea un usuario delegando en el servicio', async () => {
    const dto = { name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5', password: 'secreto123' };
    service.create.mockResolvedValue(user);

    await expect(controller.create(dto)).resolves.toEqual(user);
    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it('lista usuarios con la paginación recibida', async () => {
    service.findAll.mockResolvedValue({ items: [user], total: 1 });

    await expect(controller.findAll({ skip: 0, take: 20 })).resolves.toEqual({
      items: [user],
      total: 1,
    });
    expect(service.findAll).toHaveBeenCalledWith({ skip: 0, take: 20 });
  });

  it('busca un usuario por id', async () => {
    service.findOneById.mockResolvedValue(user);

    await expect(controller.findOne(id)).resolves.toEqual(user);
    expect(service.findOneById).toHaveBeenCalledWith(id);
  });

  it('actualiza un usuario por id', async () => {
    service.update.mockResolvedValue({ ...user, name: 'Ana María' });

    await expect(controller.update(id, { name: 'Ana María' })).resolves.toEqual({
      ...user,
      name: 'Ana María',
    });
    expect(service.update).toHaveBeenCalledWith(id, { name: 'Ana María' });
  });

  it('elimina un usuario por id', async () => {
    service.remove.mockResolvedValue(undefined);

    await expect(controller.remove(id)).resolves.toBeUndefined();
    expect(service.remove).toHaveBeenCalledWith(id);
  });
});

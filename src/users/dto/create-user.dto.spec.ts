import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateUserDto } from './create-user.dto';

describe('CreateUserDto', () => {
  const body = { name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5', password: 'secreto123' };

  const toDto = (plain: object) => plainToInstance(CreateUserDto, plain);

  it('normaliza nombre, email y rut', () => {
    const dto = toDto({ ...body, name: '  Ana  ', email: ' Ana@Mail.CL ', rut: '12.345.678-5' });

    expect(dto).toMatchObject({ name: 'Ana', email: 'ana@mail.cl', rut: '12345678-5' });
  });

  it('no reporta errores con datos válidos', async () => {
    expect(await validate(toDto(body))).toHaveLength(0);
  });

  it('reporta error si el nombre queda vacío tras quitar espacios', async () => {
    const errors = await validate(toDto({ ...body, name: '   ' }));

    expect(errors.map(({ property }) => property)).toEqual(['name']);
  });

  it('reporta errores sin romperse si los campos no son strings', async () => {
    const errors = await validate(toDto({ ...body, name: 1, email: 2, rut: 3 }));

    expect(errors.map(({ property }) => property)).toEqual(['name', 'email', 'rut']);
  });

  it('reporta error si la contraseña tiene menos de 8 o más de 72 caracteres', async () => {
    expect(await validate(toDto({ ...body, password: 'corta' }))).toHaveLength(1);
    expect(await validate(toDto({ ...body, password: 'a'.repeat(73) }))).toHaveLength(1);
  });
});

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AddMemberDto } from './add-member.dto';

describe('AddMemberDto', () => {
  const rut = '12345678-5';

  const validate = (body: object) => {
    const dto = plainToInstance(AddMemberDto, body);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };

  it.each(['instructor', 'auditor'])('acepta el rut con el rol %s', (role) => {
    const { dto, errors } = validate({ rut, role });

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject({ rut, role });
  });

  it('usa el rol de colaborador si no viene un rol', () => {
    const { dto, errors } = validate({ rut });

    expect(errors).toHaveLength(0);
    expect(dto.role).toBe('collaborator');
  });

  it('normaliza el rut con puntos', () => {
    const { dto, errors } = validate({ rut: '12.345.678-5' });

    expect(errors).toHaveLength(0);
    expect(dto.rut).toBe(rut);
  });

  it('rechaza un rut inválido', () => {
    const { errors } = validate({ rut: '12345678-9' });

    expect(errors.map(({ property }) => property)).toEqual(['rut']);
  });

  it('rechaza el rol de administrador', () => {
    const { errors } = validate({ rut, role: 'admin' });

    expect(errors.map(({ property }) => property)).toEqual(['role']);
  });

  it('rechaza los datos de creación de cuenta', () => {
    const { errors } = validate({ rut, name: 'Ana', email: 'ana@mail.cl', password: 'secreto123' });

    expect(errors.map(({ property }) => property)).toEqual(['name', 'email', 'password']);
  });
});

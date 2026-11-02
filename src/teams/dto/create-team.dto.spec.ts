import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateTeamDto } from './create-team.dto';

describe('CreateTeamDto', () => {
  const memberId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';

  const validate = (body: object) => {
    const dto = plainToInstance(CreateTeamDto, body);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };

  it('acepta el equipo con una lista de miembros', () => {
    const { dto, errors } = validate({ name: ' Ventas ', membersIds: [memberId] });

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject({ name: 'Ventas', membersIds: [memberId] });
  });

  it('usa una lista vacía si no vienen miembros', () => {
    const { dto, errors } = validate({ name: 'Ventas' });

    expect(errors).toHaveLength(0);
    expect(dto.membersIds).toEqual([]);
  });

  it('rechaza membersIds si no es un arreglo', () => {
    const { errors } = validate({ name: 'Ventas', membersIds: memberId });

    expect(errors.map(({ property }) => property)).toEqual(['membersIds']);
  });

  it('rechaza membersIds si algún elemento no es un UUID', () => {
    const { errors } = validate({ name: 'Ventas', membersIds: [memberId, 'no-es-uuid'] });

    expect(errors[0].constraints).toEqual({ isUuid: 'each value in membersIds must be a UUID' });
  });

  it('rechaza un nombre vacío', () => {
    const { errors } = validate({ name: '   ' });

    expect(errors.map(({ property }) => property)).toEqual(['name']);
  });
});

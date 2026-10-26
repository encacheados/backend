import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AssignMembersDto } from './assign-members.dto';

describe('AssignMembersDto', () => {
  const teamId = '2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d';
  const memberId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';

  const validate = (body: object) => {
    const dto = plainToInstance(AssignMembersDto, body);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };

  it('acepta el equipo con una lista de miembros', () => {
    const { dto, errors } = validate({ teamId, membersIds: [memberId] });

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject({ teamId, membersIds: [memberId] });
  });

  it('usa una lista vacía si no vienen miembros', () => {
    const { dto, errors } = validate({ teamId });

    expect(errors).toHaveLength(0);
    expect(dto.membersIds).toEqual([]);
  });

  it('rechaza un teamId que no es UUID', () => {
    const { errors } = validate({ teamId: 'ventas', membersIds: [memberId] });

    expect(errors.map(({ property }) => property)).toEqual(['teamId']);
  });

  it('rechaza membersIds si algún elemento no es un UUID', () => {
    const { errors } = validate({ teamId, membersIds: ['no-es-uuid'] });

    expect(errors.map(({ property }) => property)).toEqual(['membersIds']);
  });
});

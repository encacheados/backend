import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListMembersQueryDto } from './list-members-query.dto';

describe('ListMembersQueryDto', () => {
  const validate = (query: object) => {
    const dto = plainToInstance(ListMembersQueryDto, query);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };

  it('usa la paginación por defecto y no filtra por rol, estado ni asignaciones si no vienen en la query', () => {
    const { dto, errors } = validate({});

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject({ skip: 0, take: 20 });
    expect(dto.role).toBeUndefined();
    expect(dto.status).toBeUndefined();
    expect(dto.hasAssignments).toBeUndefined();
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('convierte hasAssignments "%s" a %s', (hasAssignments, expected) => {
    const { dto, errors } = validate({ hasAssignments });

    expect(errors).toHaveLength(0);
    expect(dto.hasAssignments).toBe(expected);
  });

  it.each(['yes', '', 'TRUE', '1'])('rechaza hasAssignments "%s"', (hasAssignments) => {
    const { errors } = validate({ hasAssignments });

    expect(errors.map(({ property }) => property)).toEqual(['hasAssignments']);
  });

  it.each(['active', 'inactive'])('acepta el estado %s', (status) => {
    const { dto, errors } = validate({ status });

    expect(errors).toHaveLength(0);
    expect(dto.status).toBe(status);
  });

  it.each(['deleted', 'ACTIVE', '', 'active,inactive'])('rechaza el estado "%s"', (status) => {
    const { errors } = validate({ status });

    expect(errors.map(({ property }) => property)).toEqual(['status']);
  });

  it.each(['admin', 'instructor', 'collaborator', 'auditor'])('acepta el rol %s', (role) => {
    const { dto, errors } = validate({ role });

    expect(errors).toHaveLength(0);
    expect(dto.role).toBe(role);
  });

  it('convierte a número la paginación que llega como string', () => {
    expect(validate({ skip: '10', take: '5' }).dto).toMatchObject({ skip: 10, take: 5 });
  });

  it('rechaza un rol que no existe', () => {
    const { errors } = validate({ role: 'superadmin' });

    expect(errors.map(({ property }) => property)).toEqual(['role']);
  });

  it('rechaza una paginación fuera de rango', () => {
    const { errors } = validate({ skip: '-1', take: '101' });

    expect(errors.map(({ property }) => property).sort()).toEqual(['skip', 'take']);
  });

  it('rechaza el filtro active, que no forma parte de la query', () => {
    const { errors } = validate({ active: 'true' });

    expect(errors.map(({ property }) => property)).toEqual(['active']);
  });
});

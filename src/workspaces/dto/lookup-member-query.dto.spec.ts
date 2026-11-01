import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { LookupMemberQueryDto } from './lookup-member-query.dto';

describe('LookupMemberQueryDto', () => {
  const invalidProperties = (query: object) =>
    validateSync(plainToInstance(LookupMemberQueryDto, query)).map(({ property }) => property);

  it.each(['12345678-5', '1000005-K'])('acepta el rut %s', (rut) => {
    expect(invalidProperties({ rut })).toEqual([]);
  });

  it.each([
    ['con dígito verificador incorrecto', '12345678-0'],
    ['con puntos', '12.345.678-5'],
    ['sin guion', '123456785'],
    ['con k minúscula', '1000005-k'],
    ['vacío', ''],
  ])('rechaza un rut %s', (_case, rut) => {
    expect(invalidProperties({ rut })).toEqual(['rut']);
  });

  it('exige el rut', () => {
    expect(invalidProperties({})).toEqual(['rut']);
  });
});

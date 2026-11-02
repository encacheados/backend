import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';

describe('PaginationQueryDto', () => {
  const toDto = (plain: object) => plainToInstance(PaginationQueryDto, plain);

  it('usa skip 0 y take 20 si no vienen en la query', () => {
    expect(toDto({})).toMatchObject({ skip: 0, take: 20 });
  });

  it('convierte a número los valores que llegan como string', () => {
    expect(toDto({ skip: '10', take: '5' })).toMatchObject({ skip: 10, take: 5 });
  });

  it('reporta error si take está fuera del rango 1..100', async () => {
    expect(await validate(toDto({ take: '0' }))).toHaveLength(1);
    expect(await validate(toDto({ take: '101' }))).toHaveLength(1);
  });
});

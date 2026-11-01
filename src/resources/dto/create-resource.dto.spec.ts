import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateResourceDto, MAX_DECLARED_FILE_NAME_LENGTH } from './create-resource.dto';

describe('CreateResourceDto', () => {
  const body = { fileName: 'Política.pdf', mimeType: 'application/pdf', sizeBytes: 2048 };

  const validate = (input: object) => {
    const dto = plainToInstance(CreateResourceDto, input);
    return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
  };

  const invalidProperties = (input: object) =>
    validate(input).errors.map(({ property }) => property);

  it('acepta un archivo declarado y quita espacios sobrantes', () => {
    const { dto, errors } = validate({
      ...body,
      fileName: ' Política.pdf ',
      mimeType: ' application/pdf ',
    });

    expect(errors).toHaveLength(0);
    expect(dto).toMatchObject(body);
  });

  it.each(['fileName', 'mimeType', 'sizeBytes'])('rechaza el body sin %s', (property) => {
    const { [property as keyof typeof body]: _omitted, ...rest } = body;

    expect(invalidProperties(rest)).toEqual([property]);
  });

  it.each(['', '   '])('rechaza un fileName vacío (%p)', (fileName) => {
    expect(invalidProperties({ ...body, fileName })).toEqual(['fileName']);
  });

  it('rechaza un fileName demasiado largo', () => {
    const fileName = `${'a'.repeat(MAX_DECLARED_FILE_NAME_LENGTH)}.pdf`;

    expect(invalidProperties({ ...body, fileName })).toEqual(['fileName']);
  });

  it('rechaza un fileName y un mimeType que no son texto', () => {
    expect(invalidProperties({ ...body, fileName: 123, mimeType: ['application/pdf'] })).toEqual([
      'fileName',
      'mimeType',
    ]);
  });

  it('rechaza un mimeType vacío', () => {
    expect(invalidProperties({ ...body, mimeType: '  ' })).toEqual(['mimeType']);
  });

  it.each([0, -1, 1.5, '2048'])('rechaza sizeBytes %p', (sizeBytes) => {
    expect(invalidProperties({ ...body, sizeBytes })).toEqual(['sizeBytes']);
  });

  it('rechaza campos extra', () => {
    expect(invalidProperties({ ...body, storagePath: 'workspaces/otro' })).toEqual(['storagePath']);
  });
});

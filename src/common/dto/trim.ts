export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// A diferencia de @IsOptional, deja pasar undefined pero valida null.
export const isPresent = (_object: object, value: unknown) => value !== undefined;

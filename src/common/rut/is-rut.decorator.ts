import { ValidationOptions, registerDecorator } from 'class-validator';
import { isValidRut } from './rut';

// Valida un RUT en formato canónico; combinar con @Transform(normalizeRut) para aceptar puntos.
export function IsRut(validationOptions?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isRut',
      target: target.constructor,
      propertyName: propertyName as string,
      options: {
        message: '$property debe ser un RUT válido con formato 12345678-K',
        ...validationOptions,
      },
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isValidRut(value),
      },
    });
  };
}

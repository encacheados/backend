import { calculateProgressPercentage } from './progress';

describe('calculateProgressPercentage', () => {
  it('redondea el avance al entero más cercano', () => {
    expect(calculateProgressPercentage(1, 3)).toBe(33);
    expect(calculateProgressPercentage(2, 3)).toBe(67);
  });

  it('devuelve 100 si completó todos los módulos', () => {
    expect(calculateProgressPercentage(4, 4)).toBe(100);
  });

  it('devuelve 0 si la versión no tiene módulos', () => {
    expect(calculateProgressPercentage(0, 0)).toBe(0);
  });
});

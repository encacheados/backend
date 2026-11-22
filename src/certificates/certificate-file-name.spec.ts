import { pickUniqueFileNames, toSafeFileName } from './certificate-file-name';

describe('toSafeFileName', () => {
  it('quita tildes, pasa a minúsculas y separa con guiones', () => {
    expect(toSafeFileName('Inducción a Seguridad')).toBe('induccion-a-seguridad.pdf');
  });

  it('convierte la ñ en n', () => {
    expect(toSafeFileName('Año del Ñandú')).toBe('ano-del-nandu.pdf');
  });

  it('no deja rutas ni puntos', () => {
    expect(toSafeFileName('../../etc/passwd')).toBe('etc-passwd.pdf');
  });

  it('quita emojis y junta los guiones repetidos', () => {
    expect(toSafeFileName('🚀 Curso   --  nuevo 🎉')).toBe('curso-nuevo.pdf');
  });

  it('usa certificado si el título queda vacío', () => {
    expect(toSafeFileName('')).toBe('certificado.pdf');
    expect(toSafeFileName('🎉🎉')).toBe('certificado.pdf');
  });

  it('limita el nombre a 80 caracteres sin terminar en guion', () => {
    const fileName = toSafeFileName(`${'a'.repeat(79)} b`);

    expect(fileName).toBe(`${'a'.repeat(79)}.pdf`);
  });

  it('limita a 80 caracteres un título muy largo', () => {
    const baseName = toSafeFileName('x'.repeat(200)).replace(/\.pdf$/, '');

    expect(baseName).toHaveLength(80);
  });
});

describe('pickUniqueFileNames', () => {
  it('deja igual los nombres que no se repiten', () => {
    expect(pickUniqueFileNames(['a.pdf', 'b.pdf'])).toEqual(['a.pdf', 'b.pdf']);
  });

  it('numera los repetidos desde el 2', () => {
    expect(pickUniqueFileNames(['induccion.pdf', 'induccion.pdf', 'induccion.pdf'])).toEqual([
      'induccion.pdf',
      'induccion-2.pdf',
      'induccion-3.pdf',
    ]);
  });

  it('no choca con un nombre que ya termina en el mismo número', () => {
    expect(pickUniqueFileNames(['induccion-2.pdf', 'induccion.pdf', 'induccion.pdf'])).toEqual([
      'induccion-2.pdf',
      'induccion.pdf',
      'induccion-3.pdf',
    ]);
  });
});

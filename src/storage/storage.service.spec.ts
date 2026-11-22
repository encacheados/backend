import { assertValidKey, attachmentDisposition, contentDisposition } from './storage.service';

describe('assertValidKey', () => {
  it('acepta keys con segmentos de letras, números y guiones', () => {
    expect(() => assertValidKey('workspaces/7a1b-2c3d/resources/9d8c-7b6a')).not.toThrow();
  });

  it.each(['../etc/passwd', 'a/../b', '/abs', 'a/', 'a//b', 'a.pdf', ''])(
    'rechaza la key %p',
    (key) => {
      expect(() => assertValidKey(key)).toThrow('Key de almacenamiento inválida');
    },
  );
});

describe('contentDisposition', () => {
  it.each(['attachment', 'inline'] as const)('arma el header %s con el nombre codificado', (type) => {
    expect(contentDisposition(type, 'Política (v2).pdf')).toBe(
      `${type}; filename*=UTF-8''Pol%C3%ADtica%20%28v2%29.pdf`,
    );
  });
});

describe('attachmentDisposition', () => {
  it('codifica el nombre en UTF-8, incluidos apóstrofes y paréntesis', () => {
    expect(attachmentDisposition("Política (v2) d'Ética.pdf")).toBe(
      "attachment; filename*=UTF-8''Pol%C3%ADtica%20%28v2%29%20d%27%C3%89tica.pdf",
    );
  });
});

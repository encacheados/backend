import { assertValidKey, attachmentDisposition } from './storage.service';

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

describe('attachmentDisposition', () => {
  it('codifica el nombre en UTF-8, incluidos apóstrofes y paréntesis', () => {
    expect(attachmentDisposition("Política (v2) d'Ética.pdf")).toBe(
      "attachment; filename*=UTF-8''Pol%C3%ADtica%20%28v2%29%20d%27%C3%89tica.pdf",
    );
  });
});

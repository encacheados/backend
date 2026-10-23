# Tests

Hay tres niveles. Cada uno se reconoce por el sufijo del archivo y tiene su propio comando:

| Nivel | Qué prueba | Dónde va el archivo | Comando |
|---|---|---|---|
| Unitario | Una clase aislada, con dobles para sus dependencias | `src/`, junto al código: `nombre.spec.ts` | `npm test` |
| Integración | Un módulo o varias piezas trabajando juntas | `test/integration/nombre.integration-spec.ts` | `npm run test:integration` |
| E2E | La app completa, solo por HTTP | `test/e2e/nombre.e2e-spec.ts` | `npm run test:e2e` |

Los comandos se corren desde la raíz del repo. El CI corre los tres niveles en cada pull request y mide su cobertura.

## Base de datos

Algunos tests de integración y e2e usan Postgres de verdad, por ejemplo los de aislamiento entre workspaces. Antes de correrlos en local, levanten la base y apliquen las migraciones:

```bash
npm run db:up
npm run db:deploy
```

Los tests crean sus propios datos (con nombres, emails y RUT aleatorios) y los borran al terminar. En el CI, el job `Tests` levanta un Postgres y aplica las migraciones antes de correrlos. Los datos de prueba compartidos están en [`support/tenant-fixtures.ts`](support/tenant-fixtures.ts).

## Agregar un test

Creen el archivo con el sufijo de su nivel en la carpeta que corresponde; no hay que tocar ninguna configuración. Como punto de partida pueden copiar uno existente:

- Unitario: [`src/app.setup.spec.ts`](../src/app.setup.spec.ts)
- Integración: [`integration/request-logger.integration-spec.ts`](integration/request-logger.integration-spec.ts)
- E2E: [`e2e/app.e2e-spec.ts`](e2e/app.e2e-spec.ts)

Llevan test unitario los archivos con lógica (controllers, services, middleware, funciones). Los módulos y `main.ts` no: los cubren los tests de integración y e2e.

## Cobertura

| Comando | Qué mide | Reporte |
|---|---|---|
| `npm run test:cov` | Solo los unitarios | `coverage/unit/lcov-report/index.html` |
| `npm run test:cov:all` | Los tres niveles juntos | `coverage/all/lcov-report/index.html` |

El primero muestra si queda lógica sin test unitario; el segundo, si queda código que ningún test ejecuta. La carpeta `coverage/` no se sube al repo.

### Cobertura mínima

`npm run test:cov` falla si la cobertura de los unitarios baja de 75 % en statements, branches, functions o lines. El umbral está en `coverageThreshold`, en el bloque `jest` de [`package.json`](../package.json). `npm test` no lo aplica, y la cobertura combinada no tiene umbral: solo informa.

### En el CI

El job `Tests` corre los dos comandos, así que un pull request con menos de 75 % en los unitarios no pasa. En la página del run quedan:

- un resumen con los porcentajes de los unitarios y de la cobertura combinada;
- el artifact `coverage`, con los reportes HTML de ambos para revisar archivo por archivo.

## Configuración

| Archivo | Para qué |
|---|---|
| Bloque `jest` de [`package.json`](../package.json) | Unitarios |
| [`jest-integration.json`](jest-integration.json) | Integración |
| [`jest-e2e.json`](jest-e2e.json) | E2E |
| [`jest-all.json`](jest-all.json) | Los tres niveles juntos, para la cobertura combinada |

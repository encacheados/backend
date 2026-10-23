// Arma en Markdown el comentario que el bot publica en cada PR: estado de los checks,
// hallazgos de Semgrep y cobertura. Lo usa el job pr-comment del CI.
//
// Entradas (variables de entorno):
//   RESULT_SEMGREP, RESULT_TYPECHECK, RESULT_TEST, RESULT_BUILD  resultado de cada job
//   SEMGREP_JSON  ruta al semgrep.json descargado del artifact (opcional)
//   HEAD_SHA      último commit de la rama del PR (opcional)
//   GITHUB_SHA, GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID  los define GitHub Actions
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Permite encontrar y actualizar el mismo comentario en cada push
const MARCADOR = '<!-- trace-pr-bot -->';
const MAX_HALLAZGOS = 20;

const env = process.env;
const repoUrl = `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}`;
// En PRs, GITHUB_SHA es el merge temporal; HEAD_SHA es el último commit de la rama
const sha = env.HEAD_SHA || env.GITHUB_SHA || '';

const checks = [
  { nombre: 'Semgrep', resultado: env.RESULT_SEMGREP },
  { nombre: 'Typecheck', resultado: env.RESULT_TYPECHECK },
  { nombre: 'Tests', resultado: env.RESULT_TEST },
  { nombre: 'Build', resultado: env.RESULT_BUILD },
];

const estados = {
  success: '✅ pasó',
  failure: '❌ falló',
  cancelled: '⚪ cancelado',
  skipped: '⏭️ omitido',
};

function celda(texto) {
  const linea = String(texto).split('\n')[0].replace(/\|/g, '\\|');
  return linea.length > 150 ? `${linea.slice(0, 150)}…` : linea;
}

function seccionChecks() {
  const filas = checks.map(
    ({ nombre, resultado }) => `| ${nombre} | ${estados[resultado] || `❔ ${resultado || 'sin datos'}`} |`,
  );
  return ['| Check | Estado |', '|---|---|', ...filas].join('\n');
}

function seccionSemgrep() {
  const archivo = env.SEMGREP_JSON;
  if (!archivo || !fs.existsSync(archivo)) {
    return '### Semgrep\n\nSin datos: el escaneo no alcanzó a terminar.';
  }
  const { results } = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  if (results.length === 0) {
    return '### Semgrep\n\n✅ Sin hallazgos nuevos.';
  }

  const filas = results.slice(0, MAX_HALLAZGOS).map((r) => {
    const ubicacion = `${r.path}:${r.start.line}`;
    const enlace = `${repoUrl}/blob/${sha}/${r.path}#L${r.start.line}`;
    return `| [\`${ubicacion}\`](${enlace}) | \`${r.check_id}\` | ${r.extra.severity} | ${celda(r.extra.message)} |`;
  });
  const restantes = results.length - MAX_HALLAZGOS;
  const titulo = results.length === 1 ? '1 hallazgo nuevo' : `${results.length} hallazgos nuevos`;

  return [
    `### Semgrep: ${titulo}`,
    '',
    '| Ubicación | Regla | Severidad | Mensaje |',
    '|---|---|---|---|',
    ...filas,
    ...(restantes > 0 ? ['', `…y ${restantes} más. El detalle está en el resumen del run.`] : []),
    '',
    'Si es un falso positivo, agrega `// nosemgrep: <regla>` en la línea anterior y justifica el motivo.',
  ].join('\n');
}

function seccionCobertura() {
  const script = path.join(__dirname, 'coverage-summary.js');
  const salida = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  return salida.trim().replace(/^## /, '### ');
}

const runUrl = `${repoUrl}/actions/runs/${env.GITHUB_RUN_ID}`;

console.log(`${MARCADOR}
## 🤖 Resultado del CI · \`${sha.slice(0, 7)}\`

${seccionChecks()}

${seccionSemgrep()}

${seccionCobertura()}

[Ver el run completo](${runUrl})`);

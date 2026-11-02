// Arma en Markdown el comentario que el bot publica en cada PR: estado de los checks,
// hallazgos de Semgrep, vulnerabilidades de Trivy, reporte de SonarQube y cobertura.
// Lo usa el job pr-comment del CI.
//
// Entradas (variables de entorno):
//   RESULT_SEMGREP, RESULT_TRIVY, RESULT_TYPECHECK, RESULT_TEST, RESULT_BUILD,
//   RESULT_SONARQUBE  resultado de cada job
//   SEMGREP_JSON  ruta al semgrep.json descargado del artifact (opcional)
//   TRIVY_JSON    ruta al trivy-report.json descargado del artifact (opcional)
//   SONAR_DIR     carpeta con los JSON del artifact sonarqube-reports (opcional)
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
  { nombre: 'Trivy', resultado: env.RESULT_TRIVY },
  { nombre: 'Typecheck', resultado: env.RESULT_TYPECHECK },
  { nombre: 'Tests', resultado: env.RESULT_TEST },
  { nombre: 'Build', resultado: env.RESULT_BUILD },
  { nombre: 'SonarQube', resultado: env.RESULT_SONARQUBE },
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

function leerJson(archivo) {
  if (!archivo || !fs.existsSync(archivo)) return null;
  return JSON.parse(fs.readFileSync(archivo, 'utf8'));
}

const SEVERIDADES_TRIVY = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'];

function seccionTrivy() {
  const reporte = leerJson(env.TRIVY_JSON);
  if (!reporte) {
    return '### Trivy\n\nSin datos: el escaneo no alcanzó a terminar.';
  }
  const vulnerabilidades = (reporte.Results || []).flatMap((r) =>
    (r.Vulnerabilities || []).map((v) => ({ ...v, Target: r.Target })),
  );
  const conteo = Object.fromEntries(SEVERIDADES_TRIVY.map((s) => [s, 0]));
  for (const v of vulnerabilidades) conteo[v.Severity || 'UNKNOWN'] += 1;

  const resumen = SEVERIDADES_TRIVY.map((s) => `${s} ${conteo[s]}`).join(' · ');
  const graves = vulnerabilidades.filter((v) => v.Severity === 'CRITICAL' || v.Severity === 'HIGH');
  if (graves.length === 0) {
    return `### Trivy\n\n✅ Sin vulnerabilidades HIGH ni CRITICAL.\n\n${resumen}`;
  }

  const filas = graves.slice(0, MAX_HALLAZGOS).map((v) => {
    const id = v.PrimaryURL ? `[${v.VulnerabilityID}](${v.PrimaryURL})` : v.VulnerabilityID;
    return `| ${v.Severity} | \`${v.PkgName}@${v.InstalledVersion}\` | ${v.FixedVersion || 'sin corrección'} | ${id} | ${celda(v.Title || '')} |`;
  });
  const restantes = graves.length - MAX_HALLAZGOS;

  return [
    `### Trivy: ${graves.length === 1 ? '1 vulnerabilidad' : `${graves.length} vulnerabilidades`} HIGH o CRITICAL`,
    '',
    resumen,
    '',
    '| Severidad | Paquete | Corregida en | ID | Título |',
    '|---|---|---|---|---|',
    ...filas,
    ...(restantes > 0 ? ['', `…y ${restantes} más. El detalle está en el artifact \`trivy-report\`.`] : []),
  ].join('\n');
}

const METRICAS_SONAR = {
  ncloc: 'Líneas de código',
  coverage: 'Cobertura (%)',
  duplicated_lines_density: 'Duplicación (%)',
};
const SEVERIDADES_SONAR = ['BLOCKER', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];
const MAX_ISSUES = 10;

// SonarQube 10+ informa la severidad en impacts; las versiones antiguas en severity
const SEVERIDAD_ANTIGUA = { BLOCKER: 'BLOCKER', CRITICAL: 'HIGH', MAJOR: 'MEDIUM', MINOR: 'LOW', INFO: 'INFO' };

function severidadIssue(issue) {
  const impactos = (issue.impacts || []).map((i) => i.severity);
  return SEVERIDADES_SONAR.find((s) => impactos.includes(s)) || SEVERIDAD_ANTIGUA[issue.severity] || 'INFO';
}

function seccionSonar() {
  const dir = env.SONAR_DIR;
  const gate = dir && leerJson(path.join(dir, 'quality-gate.json'));
  if (!gate) {
    return '### SonarQube\n\nSin datos: el análisis no alcanzó a terminar.';
  }
  const metricas = leerJson(path.join(dir, 'metrics.json'));
  const issues = leerJson(path.join(dir, 'issues.json'));

  const estado = gate.projectStatus.status;
  const lineas = [`### SonarQube: Quality Gate ${estado === 'OK' ? '✅ OK' : `❌ ${estado}`}`, ''];

  const fallidas = (gate.projectStatus.conditions || []).filter((c) => c.status !== 'OK');
  if (fallidas.length > 0) {
    lineas.push('| Condición que falló | Valor | Umbral |', '|---|---|---|');
    for (const c of fallidas) {
      lineas.push(`| ${c.metricKey} | ${c.actualValue ?? '-'} | ${c.comparator} ${c.errorThreshold} |`);
    }
    lineas.push('');
  }

  if (metricas) {
    const valores = metricas.component.measures.map(
      (m) => `${METRICAS_SONAR[m.metric] || m.metric}: ${m.value ?? '-'}`,
    );
    lineas.push(valores.join(' · '), '');
  }

  if (issues) {
    if (issues.total === 0) {
      lineas.push('✅ Sin issues abiertos.');
    } else {
      const conteo = Object.fromEntries(SEVERIDADES_SONAR.map((s) => [s, 0]));
      for (const i of issues.issues) conteo[severidadIssue(i)] += 1;
      lineas.push(
        `Issues abiertos: ${issues.total} (${SEVERIDADES_SONAR.map((s) => `${s} ${conteo[s]}`).join(' · ')})`,
        '',
      );

      const orden = (i) => SEVERIDADES_SONAR.indexOf(severidadIssue(i));
      const principales = [...issues.issues].sort((a, b) => orden(a) - orden(b)).slice(0, MAX_ISSUES);
      lineas.push('| Ubicación | Regla | Severidad | Mensaje |', '|---|---|---|---|');
      for (const i of principales) {
        const archivo = i.component.split(':').slice(1).join(':');
        const ubicacion = i.line ? `${archivo}:${i.line}` : archivo;
        const enlace = `${repoUrl}/blob/${sha}/${archivo}${i.line ? `#L${i.line}` : ''}`;
        lineas.push(`| [\`${ubicacion}\`](${enlace}) | \`${i.rule}\` | ${severidadIssue(i)} | ${celda(i.message)} |`);
      }
      if (issues.total > MAX_ISSUES) {
        lineas.push('', `…y ${issues.total - MAX_ISSUES} más. El detalle está en el artifact \`sonarqube-reports\`.`);
      }
    }
  }

  return lineas.join('\n').trimEnd();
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

${seccionTrivy()}

${seccionSonar()}

${seccionCobertura()}

[Ver el run completo](${runUrl})`);

// Imprime en Markdown el resumen de cobertura que el CI publica en el run.
const fs = require('fs');
const path = require('path');

const packageJson = require('../../package.json');
const umbral = packageJson.jest.coverageThreshold.global;
const metricas = ['statements', 'branches', 'functions', 'lines'];

const niveles = [
  { nombre: 'Unitarios', carpeta: 'unit', conUmbral: true },
  { nombre: 'Combinada (unitarios + integración + e2e)', carpeta: 'all', conUmbral: false },
];

function fila({ nombre, carpeta, conUmbral }) {
  // `carpeta` sale de la constante `niveles` ('unit' | 'all'), no de input externo.
  // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
  const archivo = path.join(__dirname, '../../coverage', carpeta, 'coverage-summary.json');
  if (!fs.existsSync(archivo)) {
    return `| ${nombre} | sin datos | | | |`;
  }
  const { total } = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  const celdas = metricas.map((metrica) => {
    const pct = total[metrica].pct;
    const bajoUmbral = conUmbral && pct < umbral[metrica];
    return bajoUmbral ? `❌ ${pct} %` : `${pct} %`;
  });
  return `| ${nombre} | ${celdas.join(' | ')} |`;
}

console.log(`## Cobertura

| Nivel | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
${niveles.map(fila).join('\n')}

El CI falla si alguna métrica de los unitarios baja de ${umbral.lines} %. La cobertura combinada es solo informativa.
El detalle por archivo está en el artifact \`coverage\` de este run.`);

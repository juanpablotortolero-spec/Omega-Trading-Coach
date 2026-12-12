// Presupuesto de tamaño del build (paso 6 de docs/PIRAMIDE_TESTING.md).
// Corre en CI después de `npm run build` y falla si un archivo pasa su tope.
// Por qué gzip: es lo que viaja por la red (Vercel comprime), así que es lo que
// el usuario espera al abrir la app. Si un PR sube un tope a propósito, que lo
// diga en su descripción y anote el nuevo valor en docs/TESTING.md.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

// kB de 1.000 bytes, igual que el informe de `vite build`.
const KB = 1000;
// Medido el 12/12/2026, en gzip, después de partir el JS principal: JS inicial
// 121,3 kB en total (entrada 4,2 + vendor-react 59,7 + vendor-supabase 57,4),
// CSS 18,1 kB y el archivo con lazy() más grande (AppAutenticada) 26,8 kB.
// Antes era un solo archivo de 146,5 kB. Los topes dejan ~5-10 % de margen en
// lo que ya pesa mucho; el de archivos con lazy() avisa si uno se infla.
const BUDGETS_GZIP = {
  // Suma de todo lo que index.html carga antes de pintar (entrada + modulepreload).
  initialJsTotal: 130 * KB,
  lazyJs: 35 * KB,
  css: 20 * KB,
};

const distDir = new URL('../dist/', import.meta.url).pathname;
const assetsDir = join(distDir, 'assets');
const html = readFileSync(join(distDir, 'index.html'), 'utf8');
// JS inicial: el <script> de entrada más los <link rel="modulepreload"> que Vite
// agrega por los archivos de librerías (manualChunks en vite.config.ts). Todo eso
// se baja antes de pintar, así que se mide como un solo total. El resto son
// archivos que se piden con lazy().
const entryMatch = html.match(/<script[^>]+src="\/assets\/([^"]+\.js)"/);
if (!entryMatch) {
  console.error('No se encontró el JS de entrada en dist/index.html. ¿Corrió `npm run build`?');
  process.exit(1);
}
const preloadFiles = [...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\/assets\/([^"]+\.js)"/g)].map(
  (match) => match[1],
);
const initialFiles = new Set([entryMatch[1], ...preloadFiles]);

const rows = readdirSync(assetsDir)
  .filter((file) => file.endsWith('.js') || file.endsWith('.css'))
  .map((file) => {
    const gzip = gzipSync(readFileSync(join(assetsDir, file))).length;
    const kind = file.endsWith('.css') ? 'css' : initialFiles.has(file) ? 'initialJs' : 'lazyJs';
    // Los archivos iniciales no tienen tope propio: cuenta su suma (abajo).
    return { file, kind, gzip, budget: kind === 'initialJs' ? Infinity : BUDGETS_GZIP[kind] };
  })
  .sort((a, b) => b.gzip - a.gzip);

const format = (bytes) => `${(bytes / KB).toFixed(1)} kB`;
const over = rows.filter((row) => row.gzip > row.budget);

const initialRows = rows.filter((row) => row.kind === 'initialJs');
const initialTotal = initialRows.reduce((sum, row) => sum + row.gzip, 0);
if (initialTotal > BUDGETS_GZIP.initialJsTotal) {
  over.push({ file: `JS inicial (${initialRows.length} archivos)`, gzip: initialTotal });
}
console.log(
  `${initialTotal > BUDGETS_GZIP.initialJsTotal ? '✖' : '✓'} JS inicial: ${format(initialTotal)} gzip (tope ${format(BUDGETS_GZIP.initialJsTotal)})`,
);
initialRows.forEach((row) => console.log(`    ${row.file}: ${format(row.gzip)}`));

for (const row of rows.filter((row) => row.kind !== 'initialJs').slice(0, 4)) {
  console.log(
    `${row.gzip > row.budget ? '✖' : '✓'} ${row.file}: ${format(row.gzip)} gzip (tope ${format(row.budget)})`,
  );
}
console.log(`… ${rows.length} archivos revisados.`);

if (over.length > 0) {
  console.error(`\n${over.length} archivo(s) pasan su tope de tamaño:`);
  over.forEach((row) => console.error(`  ${row.file}: ${format(row.gzip)}`));
  process.exit(1);
}

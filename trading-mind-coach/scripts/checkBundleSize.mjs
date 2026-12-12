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
// Medido el 11/12/2026, en gzip: JS principal 146,5 kB, CSS 18,1 kB y la
// página más grande (JournalEntry) 16,5 kB. Los topes dejan ~5-10 % de margen
// en lo que ya pesa mucho; el de páginas avisa si una se infla al doble.
const BUDGETS_GZIP = {
  entryJs: 155 * KB,
  lazyJs: 35 * KB,
  css: 20 * KB,
};

const distDir = new URL('../dist/', import.meta.url).pathname;
const assetsDir = join(distDir, 'assets');
const html = readFileSync(join(distDir, 'index.html'), 'utf8');
// El JS de entrada es el que index.html carga directo; el resto son páginas con lazy().
const entryMatch = html.match(/<script[^>]+src="\/assets\/([^"]+\.js)"/);
if (!entryMatch) {
  console.error('No se encontró el JS de entrada en dist/index.html. ¿Corrió `npm run build`?');
  process.exit(1);
}
const entryFile = entryMatch[1];

const rows = readdirSync(assetsDir)
  .filter((file) => file.endsWith('.js') || file.endsWith('.css'))
  .map((file) => {
    const gzip = gzipSync(readFileSync(join(assetsDir, file))).length;
    const kind = file.endsWith('.css') ? 'css' : file === entryFile ? 'entryJs' : 'lazyJs';
    return { file, kind, gzip, budget: BUDGETS_GZIP[kind] };
  })
  .sort((a, b) => b.gzip - a.gzip);

const format = (bytes) => `${(bytes / KB).toFixed(1)} kB`;
const over = rows.filter((row) => row.gzip > row.budget);

for (const row of rows.slice(0, 5)) {
  console.log(
    `${row.gzip > row.budget ? '✖' : '✓'} ${row.file}: ${format(row.gzip)} gzip (tope ${format(row.budget)})`,
  );
}
console.log(`… ${rows.length} archivos revisados.`);

if (over.length > 0) {
  console.error(`\n${over.length} archivo(s) pasan su tope de tamaño:`);
  over.forEach((row) => console.error(`  ${row.file}: ${format(row.gzip)} > ${format(row.budget)}`));
  process.exit(1);
}

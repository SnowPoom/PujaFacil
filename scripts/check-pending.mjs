/**
 * Lista los stubs que siguen pendientes. Con --release termina en error si queda alguno,
 * para que el build final no pueda publicarse con respuestas 501 o pantallas vacías.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const patterns = [/registerPending\(app/, /<PendingNotice /, /NOT_IMPLEMENTED|const pending = /];

async function* sourceFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!['node_modules', 'dist', 'generated', 'tests'].includes(entry.name)) yield* sourceFiles(path);
    } else if (/\.(ts|svelte)$/.test(entry.name)) yield path;
  }
}

const pending = [];
for (const directory of ['services', 'apps']) {
  for await (const file of sourceFiles(join(root, directory))) {
    const source = await readFile(file, 'utf8');
    if (!patterns.some((pattern) => pattern.test(source))) continue;
    const routes = [...source.matchAll(/^\s+'((?:GET|POST|PUT|PATCH|DELETE) \S+)',$/gm)].map((match) => match[1]);
    pending.push({ file: relative(root, file).replaceAll('\\', '/'), routes });
  }
}

const routeCount = pending.reduce((total, item) => total + item.routes.length, 0);
console.log(`${pending.length} archivos con stubs, ${routeCount} rutas pendientes`);
for (const { file, routes } of pending) {
  console.log(`- ${file}`);
  for (const route of routes) console.log(`    ${route}`);
}
if (process.argv.includes('--release') && pending.length > 0) {
  console.error('No se puede publicar: quedan stubs.');
  process.exit(1);
}

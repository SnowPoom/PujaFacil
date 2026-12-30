/** Copia la CA pública de desarrollo a .local/tls/ca.crt (excluida de Git) para el navegador y npm run dev. */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
mkdirSync(join(root, '.local/tls'), { recursive: true });
execFileSync('docker', ['compose', 'cp', 'init-certs:/out/trust/ca.crt', '.local/tls/ca.crt'], {
  cwd: root,
  stdio: 'inherit',
});
console.log('CA copiada en .local/tls/ca.crt');

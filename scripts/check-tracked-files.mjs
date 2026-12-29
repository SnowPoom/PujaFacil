/** Falla si Git versiona (o está por versionar) entornos reales, claves, volcados o archivos privados. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  cwd: root,
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean);

const forbiddenNames = [
  /(^|\/)\.env(?!\.example$)[^/]*$/,
  /\.(pem|key|crt|p12|pfx|dump)$/,
  /(^|\/)storage\//,
  /(^|\/)secrets\.ya?ml$/,
];
// Se construye por partes para que este archivo no se detecte a sí mismo.
const privateKeyHeader = new RegExp(`-----BEGIN [A-Z ]*${'PRIVATE'} KEY-----`);

const problems = files.filter((file) => {
  if (forbiddenNames.some((pattern) => pattern.test(file))) return true;
  if (/\.(png|jpe?g|ico|docx|pdf)$/.test(file)) return false;
  try {
    return privateKeyHeader.test(readFileSync(join(root, file), 'utf8'));
  } catch {
    return false; // Archivo eliminado en el árbol de trabajo.
  }
});

if (problems.length > 0) {
  console.error(`Archivos que no deben versionarse:\n${problems.map((file) => `- ${file}`).join('\n')}`);
  process.exit(1);
}
console.log(`${files.length} archivos revisados: sin entornos reales, claves ni archivos privados.`);

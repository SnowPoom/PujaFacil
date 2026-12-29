/** Crea .env a partir de .env.example con secretos aleatorios. Nunca sobrescribe un .env existente. */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const target = join(root, '.env');
if (existsSync(target)) {
  console.error('.env ya existe y no se modificó. Muévelo si quieres generar uno nuevo.');
  console.error('Un .env nuevo no abre las bases ya creadas: sus contraseñas se fijaron al crear los volúmenes.');
  process.exit(1);
}

const values = new Map([['LOCAL_CA', encodeURIComponent(join(root, '.local/tls/ca.crt').replaceAll('\\', '/'))]]);
const lines = readFileSync(join(root, '.env.example'), 'utf8').split('\n').map((line) => {
  const match = /^([A-Z_]+)=(.*)$/.exec(line);
  if (!match) return line;
  const [, name, template] = match;
  // Hexadecimal: se puede usar en una URL sin codificar.
  const value =
    template === 'CAMBIAR'
      ? randomBytes(24).toString('hex')
      : template.replace(/\$\{([A-Z_]+)\}/g, (_, key) => values.get(key) ?? '');
  values.set(name, value);
  return `${name}=${value}`;
});
writeFileSync(target, lines.join('\n'), { mode: 0o600, flag: 'wx' });
console.log('.env creado con secretos locales aleatorios.');

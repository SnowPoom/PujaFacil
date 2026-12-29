import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv } from 'vite';

/** En desarrollo las rutas relativas se envían al gateway o al servicio local, igual que en producción. */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', 'DEV_PROXY_');
  const target = (service: string, port: number) => env[`DEV_PROXY_${service}`] ?? `http://127.0.0.1:${port}`;
  return {
    plugins: [svelte()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api/identity': target('IDENTITY', 4101),
        '/api/commercial': target('COMMERCIAL', 4102),
        '/api/messaging': target('MESSAGING', 4103),
        '/api/audit': target('AUDIT', 4104),
        '/ws': { target: target('MESSAGING', 4103), ws: true },
      },
    },
  };
});

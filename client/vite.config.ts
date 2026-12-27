import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const domain = fileURLToPath(new URL('../server/src/domain', import.meta.url));

// base './' — сборка открывается из любой папки: /app/ на своём сервере или GitHub Pages.
// Логика шкалы и итогов — общая с сервером (@domain → server/src/domain), демо считает так же.
// В разработке /v1 проксируется на сервер (npm run dev в server/).
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 7)) }, // чтобы сбой знал свою версию
  plugins: [react()],
  resolve: { alias: { '@domain': domain } },
  server: { host: true, proxy: { '/v1': 'http://localhost:3000' }, fs: { allow: ['..'] } },
  build: { target: 'es2022', sourcemap: true },
});

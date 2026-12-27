import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Сервер одним файлом. Отдельно от deploy.ts, чтобы тест проверял тот же файл, что уходит на Vercel.
export const bundle = (outfile: string) =>
  build({
    entryPoints: [fileURLToPath(new URL('./vercel.ts', import.meta.url))],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    external: ['pg-native'],
    // node-fetch внутри grammy узнаёт классы по имени. Без этого esbuild переименует
    // AbortSignal в AbortSignal2, и ни один запрос бота не уйдёт.
    keepNames: true,
    footer: { js: 'module.exports = module.exports.default;' },
  });

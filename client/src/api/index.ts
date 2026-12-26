import { inTelegram } from '../tg.ts';
import { createDemoApi } from './demo.ts';
import { createHttpApi } from './http.ts';
import type { Api } from './types.ts';
import { bump } from '../store.ts';

// В Telegram — настоящий сервер. В браузере или с VITE_DEMO=1 — демо на выдуманных данных.
const forceDemo = import.meta.env.VITE_DEMO === '1' || new URLSearchParams(location.search).has('demo');

export const api: Api = inTelegram && !forceDemo ? createHttpApi(bump) : createDemoApi();

export * from './types.ts';

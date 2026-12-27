import { Api } from 'grammy';
import type { Config } from '../config.ts';

// Говорит Telegram, куда слать сообщения бота, и ставит кнопку приложения рядом с полем ввода.
export async function setupBots(config: Config) {
  const secret_token = config.WEBHOOK_SECRET;
  const main = new Api(config.BOT_TOKEN);
  await main.setWebhook(`${config.PUBLIC_URL}/tg/webhook`, { secret_token });
  await main.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Кинокубрик', web_app: { url: config.MINI_APP_URL } } });
  await main.setMyCommands([{ command: 'start', description: 'Открыть Кинокубрик' }]);
  if (config.ADMIN_BOT_TOKEN) await new Api(config.ADMIN_BOT_TOKEN).setWebhook(`${config.PUBLIC_URL}/tg/admin-webhook`, { secret_token });
  return (await main.getMe()).username;
}

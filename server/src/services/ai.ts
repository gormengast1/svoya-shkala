import Anthropic from '@anthropic-ai/sdk';

// Один слой для всего ИИ: советник «Лампа», поиск по описанию, портрет вкуса, перевод описаний.
// Провайдер — Claude; сменить можно здесь, не трогая остальной код.
// Провайдеру уходят названия и оценки, без имён, фото и переписки. Тексты запросов не храним.

export type AiFeature = 'advisor' | 'describe-search' | 'portrait' | 'translate' | 'event-parse';

export interface AiUsage {
  feature: AiFeature;
  inputTokens: number;
  outputTokens: number;
  ms: number;
}

const SYSTEM: Record<AiFeature, string> = {
  advisor:
    'Ты — «Лампа», советник по кино и книгам в приложении «Своя шкала». Отвечай по-русски или на языке вопроса, коротко и тепло, как друг-киноман. ' +
    'Советуй только из переданного списка кандидатов, не выдумывай фильмы, годы и факты. Для каждой рекомендации — одна причина из данных человека.',
  'describe-search':
    'По описанию сюжета назови фильм, сериал или книгу. Верни JSON {"candidates":[{"title":"","year":0,"kind":"film|series|book"}]} до 5 вариантов. ' +
    'Если не уверен — меньше вариантов. Ничего, кроме JSON.',
  portrait:
    'Опиши вкус человека одним абзацем по его оценкам. У каждого утверждения — 1–2 фильма-доказательства из данных. Без комплиментов и общих слов.',
  'event-parse':
    'Это анонс показа фильма, книжной встречи или разговора в Ташкенте. Верни JSON {"place":"","kind":"screening|book|talk","price":0,"langs":[],"sessions":[{"date":"YYYY-MM-DD","time":"HH:MM","title":""}]}. ' +
    'Каждый сеанс отдельно. Год выбирай ближайший к дате поста. Название — как в тексте, без кавычек и года. Не выдумывай: чего нет в тексте — не пиши. Ничего, кроме JSON.',
  translate:
    'Переведи описание фильма или книги на узбекский. Верни JSON {"latn":"","cyrl":""} — латиница и кириллица. Имена и названия не переводи, если у них нет принятого узбекского варианта.',
};

export function createAi(apiKey: string | undefined, model: string, onUsage: (u: AiUsage) => void = () => {}) {
  const client = apiKey ? new Anthropic({ apiKey }) : null;

  async function ask(feature: AiFeature, user: string, maxTokens = 800): Promise<string> {
    if (!client) throw new Error('ИИ не настроен: нет ANTHROPIC_API_KEY');
    const started = Date.now();
    const res = await client.messages.create({
      model,
      max_tokens: maxTokens,
      system: SYSTEM[feature],
      messages: [{ role: 'user', content: user }],
    });
    onUsage({
      feature,
      inputTokens: res.usage.input_tokens,
      outputTokens: res.usage.output_tokens,
      ms: Date.now() - started,
    });
    return res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  }

  return {
    enabled: client != null,
    ask,
    async json<T>(feature: AiFeature, user: string): Promise<T | null> {
      const text = await ask(feature, user);
      const m = /\{[\s\S]*\}/.exec(text);
      if (!m) return null;
      try {
        return JSON.parse(m[0]) as T;
      } catch {
        return null;
      }
    },
  };
}

export type Ai = ReturnType<typeof createAi>;

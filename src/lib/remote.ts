import type { Lang } from '../i18n';

type LanguageSession = {
  prompt: (text: string) => Promise<string>;
  destroy?: () => void;
};

type LanguageModelApi = {
  availability: () => Promise<string>;
  create: (options?: { systemPrompt?: string }) => Promise<LanguageSession>;
};

const SYSTEM =
  'Answer only from the OCR text the user provides. If the text does not say, say you cannot tell. Never give medical advice. Never invent an expiry date or an ingredient. Reply in the requested language, in short spoken sentences.';

function languageModel(): LanguageModelApi | null {
  const host = globalThis as unknown as {
    LanguageModel?: LanguageModelApi;
    ai?: { languageModel?: LanguageModelApi };
  };
  return host.LanguageModel ?? host.ai?.languageModel ?? null;
}

export async function chromeAvailability(): Promise<string> {
  const api = languageModel();
  if (!api) return 'unavailable';
  try {
    return await api.availability();
  } catch {
    return 'unavailable';
  }
}

export async function askChrome(ocrText: string, question: string, lang: Lang): Promise<string | null> {
  const api = languageModel();
  if (!api) return null;
  const status = await chromeAvailability();
  if (status === 'unavailable' || status === 'no') return null;
  const session = await api.create({ systemPrompt: SYSTEM });
  try {
    const answer = await session.prompt(`Language: ${lang === 'zh' ? 'Chinese' : 'English'}\nOCR text:\n${ocrText}\n\nQuestion: ${question}`);
    const trimmed = answer.trim();
    return trimmed || null;
  } finally {
    session.destroy?.();
  }
}

export type EndpointSettings = {
  baseUrl: string;
  model: string;
  apiKey: string;
  allowText: boolean;
};

export async function askEndpoint(
  settings: EndpointSettings,
  ocrText: string,
  question: string,
  lang: Lang,
): Promise<string> {
  const root = settings.baseUrl.trim().replace(/\/$/, '');
  if (!root) throw new Error('missing endpoint');
  const response = await fetch(`${root}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(settings.apiKey.trim() ? { Authorization: `Bearer ${settings.apiKey.trim()}` } : {}),
    },
    body: JSON.stringify({
      model: settings.model.trim() || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `Language: ${lang === 'zh' ? 'Chinese' : 'English'}\nOCR text:\n${ocrText}\n\nQuestion: ${question}`,
        },
      ],
    }),
  });
  if (!response.ok) throw new Error(`endpoint ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('empty endpoint answer');
  return text;
}

import type { Lang } from '../i18n';

type RecResult = { isFinal: boolean; 0?: { transcript: string } };
type RecEvent = { resultIndex: number; results: ArrayLike<RecResult> };
type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: RecEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  onend: (() => void) | null;
};
type RecCtor = new () => Rec;

function ctor(): RecCtor | null {
  if (typeof window === 'undefined') return null;
  const extended = window as Window & { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return extended.SpeechRecognition ?? extended.webkitSpeechRecognition ?? null;
}

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function canListen(): boolean {
  return ctor() !== null;
}

function chunks(text: string): string[] {
  const pieces = text.split(/(?<=[。！？.!?])/).map((part) => part.trim()).filter(Boolean);
  const out: string[] = [];
  let buf = '';
  for (const piece of pieces) {
    if ((buf + piece).length > 180 && buf) {
      out.push(buf);
      buf = piece;
    } else {
      buf += piece;
    }
  }
  if (buf) out.push(buf);
  return out.length ? out : [text];
}

function pickVoice(lang: Lang): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang === 'zh' ? 'zh' : 'en';
  return (
    voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix) && voice.localService) ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix)) ??
    null
  );
}

export function stopSpeaking(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}

export function speakText(text: string, lang: Lang, onEnd: () => void): boolean {
  if (!canSpeak() || !text.trim()) return false;
  window.speechSynthesis.cancel();
  const parts = chunks(text);
  let index = 0;
  const say = () => {
    const utterance = new SpeechSynthesisUtterance(parts[index] ?? '');
    utterance.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
    utterance.rate = 0.96;
    const voice = pickVoice(lang);
    if (voice) utterance.voice = voice;
    utterance.onend = () => {
      index += 1;
      if (index < parts.length) say();
      else onEnd();
    };
    utterance.onerror = () => onEnd();
    window.speechSynthesis.speak(utterance);
  };
  say();
  return true;
}

export function listenOnce(
  lang: Lang,
  onText: (text: string, final: boolean) => void,
  onEnd: () => void,
): { stop: () => void } | null {
  const Ctor = ctor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  rec.onresult = (event) => {
    let text = '';
    let final = false;
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const row = event.results[i];
      text += row?.[0]?.transcript ?? '';
      if (row?.isFinal) final = true;
    }
    onText(text, final);
  };
  rec.onerror = () => onEnd();
  rec.onend = () => onEnd();
  rec.start();
  return { stop: () => rec.stop() };
}

export function isReadCommand(text: string): boolean {
  return /^(开始|看这里|读取|读一下|look|read|read this)$/i.test(text.trim());
}

/** Resolves once nothing is being spoken (or after `maxMs`), so a follow-up never cuts the first answer. */
export function whenQuiet(maxMs = 60_000): Promise<void> {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (!canSpeak() || !window.speechSynthesis.speaking || Date.now() - started > maxMs) resolve();
      else setTimeout(tick, 300);
    };
    tick();
  });
}

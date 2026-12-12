import type { Lang } from '../i18n';
import { DEFAULT_RATE, gapMs, Readback, splitSentences } from './readback';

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

function pickVoice(lang: Lang): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang === 'zh' ? 'zh' : 'en';
  return (
    voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix) && voice.localService) ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix)) ??
    null
  );
}

type Session = { readback: Readback; lang: Lang; rate: number; token: number; onEnd: () => void; timer: number | null };
let session: Session | null = null;
let tokenCounter = 0;

function clearTimer(): void {
  if (session?.timer != null) window.clearTimeout(session.timer);
  if (session) session.timer = null;
}

export function stopSpeaking(): void {
  if (!canSpeak()) return;
  clearTimer();
  if (session) session.token = -1;
  window.speechSynthesis.cancel();
}

function playRange(active: Session, from: number, to: number): void {
  const index = from;
  const part = active.readback.parts[index];
  if (part === undefined) {
    active.readback.finish();
    active.onEnd();
    return;
  }
  active.readback.begin(index);
  const utterance = new SpeechSynthesisUtterance(part);
  utterance.lang = active.lang === 'zh' ? 'zh-CN' : 'en-US';
  utterance.rate = active.rate;
  const voice = pickVoice(active.lang);
  if (voice) utterance.voice = voice;
  const next = () => {
    if (session !== active || active.token === -1) return;
    if (index + 1 < to) {
      const gap = gapMs(active.rate);
      if (gap > 0) active.timer = window.setTimeout(() => playRange(active, index + 1, to), gap);
      else playRange(active, index + 1, to);
    } else {
      active.readback.finish();
      active.onEnd();
    }
  };
  utterance.onend = next;
  utterance.onerror = () => {
    if (session === active && active.token !== -1) active.onEnd();
  };
  window.speechSynthesis.speak(utterance);
}

/** One utterance per sentence, so a slower rate gets a pause and R can repeat one sentence. */
export function speakText(text: string, lang: Lang, onEnd: () => void, rate: number = DEFAULT_RATE): boolean {
  if (!canSpeak() || !text.trim()) return false;
  stopSpeaking();
  const parts = splitSentences(text);
  if (!parts.length) return false;
  tokenCounter += 1;
  const active: Session = { readback: new Readback(parts), lang, rate, token: tokenCounter, onEnd, timer: null };
  session = active;
  playRange(active, 0, parts.length);
  return true;
}

/** R: say the current sentence again (and carry on), or the last sentence once if speech has finished. */
export function repeatLastSentence(): boolean {
  if (!canSpeak() || !session) return false;
  const range = session.readback.repeat();
  if (!range) return false;
  const active = session;
  clearTimer();
  window.speechSynthesis.cancel();
  tokenCounter += 1;
  active.token = tokenCounter;
  playRange(active, range.from, range.to);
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

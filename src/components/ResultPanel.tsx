import type { RefObject } from 'react';
import type { ReadResult } from '../lib/analyze';
import { t, type Lang } from '../i18n';

const PROMPTS = [
  { zh: '多少钱', en: 'Prices' },
  { zh: '什么时候过期', en: 'Expiry' },
  { zh: '怎么吃', en: 'Dose' },
  { zh: '有花生吗', en: 'Peanuts' },
  { zh: '读第二段', en: 'Second paragraph' },
];

type Props = {
  lang: Lang;
  result: ReadResult | null;
  busy: boolean;
  progressLabel: string;
  progressPct: number;
  error: string;
  imageUrl: string | null;
  imageAlt: string;
  question: string;
  answer: string;
  answerSource: string;
  scene: string;
  sceneStatus: string;
  speaking: boolean;
  listening: boolean;
  screenReader: boolean;
  mic: boolean;
  compareText: string | null;
  slotA: string | null;
  slotB: string | null;
  onPlace: (slot: 'a' | 'b') => void;
  onRetry: () => void;
  onQuestion: (value: string) => void;
  onAsk: (question: string) => void;
  onVoice: () => void;
  onReplay: () => void;
  onStop: () => void;
  onScene: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
};

export function ResultPanel(props: Props) {
  const { lang, result } = props;
  return (
    <section className="panel" aria-busy={props.busy} aria-labelledby="result-title">
      <h2 id="result-title" tabIndex={-1} ref={props.headingRef}>
        {t(lang, 'result')}
      </h2>
      {props.busy && (
        <div className="progress">
          <p>
            {t(lang, 'progress')}：{props.progressLabel}
          </p>
          <div
            className={props.progressPct === 0 ? 'track indeterminate' : 'track'}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={props.progressPct}
            aria-valuetext={props.progressLabel}
          >
            <span style={{ width: `${props.progressPct}%` }} />
          </div>
        </div>
      )}
      {props.error && (
        <div className="error-row">
          <p className="error">{props.error}</p>
          <button type="button" className="btn" onClick={props.onRetry}>
            {t(lang, 'retry')}
          </button>
        </div>
      )}
      {!result && props.imageUrl && <img className="preview" src={props.imageUrl} alt={props.imageAlt} />}
      {!result && !props.busy && !props.error && <p>{t(lang, 'empty')}</p>}
      {result && (
        <>
          {result.couldNotRead && <p className="note">{lang === 'zh' ? result.speechZh : result.speechEn}</p>}
          {props.compareText && (
            <div className="alert" role="status">
              <p className="kicker">{t(lang, 'compareBoxes')}</p>
              <p>{props.compareText}</p>
            </div>
          )}
          {result.alerts.length > 0 ? (
            <div className="alert" role="alert">
              <p className="kicker">{t(lang, 'alerts')}</p>
              {result.alerts.map((alert) => (
                <p key={alert.id}>
                  <strong>{lang === 'zh' ? alert.titleZh : alert.titleEn}。</strong>{' '}
                  {lang === 'zh' ? alert.speechZh : alert.speechEn}
                </p>
              ))}
            </div>
          ) : (
            !result.couldNotRead && <p className="note">{t(lang, 'noAlerts')}</p>
          )}
          {(lang === 'zh' ? result.disclaimerZh : result.disclaimerEn) && (
            <div className="disclaimer">
              <p>{lang === 'zh' ? result.disclaimerZh : result.disclaimerEn}</p>
            </div>
          )}
          {props.imageUrl && <img className="preview" src={props.imageUrl} alt={props.imageAlt} />}
          {result.fields.length > 0 && (
            <>
              <h3>{t(lang, 'fields')}</h3>
              <dl>
                {result.fields.map((field) => (
                  <div className="field" key={field.id}>
                    <dt>{lang === 'zh' ? field.labelZh : field.labelEn}</dt>
                    <dd>{field.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {result.notes.length > 0 && (
            <div className="note">
              <p className="kicker">{t(lang, 'notes')}</p>
              {result.notes.map((note) => (
                <p key={note.zh}>{lang === 'zh' ? note.zh : note.en}</p>
              ))}
            </div>
          )}
          {props.scene && (
            <div className="note">
              <p className="kicker">{t(lang, 'sceneLabel')}</p>
              <p>{props.scene}</p>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => props.onPlace('a')}>
              {t(lang, 'placeA')}
              {props.slotA ? ` ${props.slotA}` : ''}
            </button>
            <button type="button" className="btn" onClick={() => props.onPlace('b')}>
              {t(lang, 'placeB')}
              {props.slotB ? ` ${props.slotB}` : ''}
            </button>
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={props.onReplay}>
              {t(lang, 'replay')}
            </button>
            {props.speaking && (
              <button type="button" className="btn" onClick={props.onStop}>
                {t(lang, 'stop')}
              </button>
            )}
            <button type="button" className="btn" onClick={props.onScene} disabled={props.busy || !props.imageUrl}>
              {props.sceneStatus || t(lang, 'scene')}
            </button>
          </div>
          <form
            className="ask"
            onSubmit={(event) => {
              event.preventDefault();
              props.onAsk(props.question);
            }}
          >
            <label htmlFor="question">{t(lang, 'ask')}</label>
            <input id="question" value={props.question} onChange={(event) => props.onQuestion(event.target.value)} />
            <div className="chips">
              {PROMPTS.map((prompt) => {
                const text = lang === 'zh' ? prompt.zh : prompt.en;
                return (
                  <button key={text} type="button" className="btn" onClick={() => props.onAsk(text)}>
                    {text}
                  </button>
                );
              })}
            </div>
            <div className="row">
              <button type="submit" className="btn">
                {t(lang, 'askSubmit')}
              </button>
              <button type="button" className="btn" id="voice-follow" onClick={props.onVoice} disabled={!props.mic}>
                {props.listening ? t(lang, 'listening') : t(lang, 'voice')}
              </button>
            </div>
            {!props.mic && <p className="fine">{t(lang, 'noMic')}</p>}
          </form>
          {props.answer && (
            <div className="answer" aria-live={props.screenReader ? 'off' : 'polite'}>
              <p>{props.answer}</p>
              {props.answerSource && <p className="fine">{props.answerSource}</p>}
            </div>
          )}
          <details>
            <summary>{t(lang, 'raw')}</summary>
            <pre>{result.normalizedText || '—'}</pre>
          </details>
        </>
      )}
    </section>
  );
}

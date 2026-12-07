import { useEffect, useMemo, useRef, useState } from 'react';
import { SettingsDialog } from './components/SettingsDialog.tsx';
import { ResultPanel } from './components/ResultPanel.tsx';
import { t, type Lang } from './i18n.ts';
import { DEFAULT_ALLERGIES } from './lib/allergens.ts';
import { analyzeLabel, type ReadResult } from './lib/analyze.ts';
import { todayCivil } from './lib/dates.ts';
import { buzz } from './lib/haptics.ts';
import { describeOcrProgress, progressValue, recognizeImage } from './lib/ocr.ts';
import { answerQuestion } from './lib/qa.ts';
import { askChrome, askEndpoint, type EndpointSettings } from './lib/remote.ts';
import { SAMPLES, sampleUrl, type Sample } from './lib/samples.ts';
import { describeScene } from './lib/scene.ts';
import { startFramingGuide } from './framing/session.ts';
import { compareMedicines, type CompareSide } from './lib/compare.ts';
import { loadProfile, saveProfile } from './lib/profile.ts';
import { canListen, canSpeak, isReadCommand, listenOnce, speakText, stopSpeaking } from './lib/speech.ts';

const EMPTY_ENDPOINT: EndpointSettings = { baseUrl: '', model: '', apiKey: '', allowText: false };

function readStored<T>(key: string, fallback: T, check: (value: unknown) => value is T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return check(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function isLang(value: unknown): value is Lang {
  return value === 'zh' || value === 'en';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isEndpoint(value: unknown): value is EndpointSettings {
  if (!value || typeof value !== 'object') return false;
  const item = value as EndpointSettings;
  return typeof item.baseUrl === 'string' && typeof item.model === 'string' && typeof item.apiKey === 'string' && typeof item.allowText === 'boolean';
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => readStored('lumen.lang', 'zh', isLang));
  const [contrast, setContrast] = useState(() => localStorage.getItem('lumen.theme') === 'contrast');
  const [scale, setScale] = useState(() => {
    const saved = localStorage.getItem('lumen.scale');
    return saved === '2' || saved === '3' ? saved : '1';
  });
  const [allergies, setAllergies] = useState<string[]>(() => readStored('lumen.allergies', DEFAULT_ALLERGIES, isStringArray));
  const [medicines, setMedicines] = useState<string[]>([]);
  const [vibrate, setVibrate] = useState(() => localStorage.getItem('lumen.vibrate') !== 'off');
  const [endpoint, setEndpoint] = useState<EndpointSettings>(() => readStored('lumen.endpoint', EMPTY_ENDPOINT, isEndpoint));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [install, setInstall] = useState<BeforeInstallPromptEvent | null>(null);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageAlt, setImageAlt] = useState('');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [ocrText, setOcrText] = useState('');
  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [answerSource, setAnswerSource] = useState('');
  const [scene, setScene] = useState('');
  const [sceneStatus, setSceneStatus] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [guideHint, setGuideHint] = useState('');
  const [boxA, setBoxA] = useState<CompareSide | null>(null);
  const [boxB, setBoxB] = useState<CompareSide | null>(null);
  const [compareText, setCompareText] = useState<string | null>(null);
  const [activeSample, setActiveSample] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listenRef = useRef<{ stop: () => void } | null>(null);
  const blobRef = useRef<Blob | null>(null);

  const result = useMemo<ReadResult | null>(() => {
    if (!ocrText) return null;
    return analyzeLabel(ocrText, { today: todayCivil(), allergies, medicines });
  }, [ocrText, allergies, medicines]);

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.documentElement.dataset.theme = contrast ? 'contrast' : 'paper';
    document.documentElement.dataset.scale = scale;
    document.title = lang === 'zh' ? '流明 Lumen' : 'Lumen 流明';
  }, [lang, contrast, scale]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstall(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onInstall);
    if (canSpeak()) window.speechSynthesis.getVoices();
    void loadProfile().then((profile) => {
      setAllergies(profile.allergies);
      setMedicines(profile.medicines);
    });
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstall);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function say(text: string) {
    stopSpeaking();
    const started = speakText(text, lang, () => setSpeaking(false));
    setSpeaking(started);
  }

  function speechOf(read: ReadResult): string {
    return lang === 'zh' ? read.speechZh : read.speechEn;
  }

  function remember(nextBlob: Blob, url: string, alt: string) {
    setImageUrl((prev) => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
      return url;
    });
    setBlob(nextBlob);
    blobRef.current = nextBlob;
    setImageAlt(alt);
    setScene('');
    setSceneStatus('');
    setAnswer('');
    setAnswerSource('');
  }

  async function runRead(nextBlob: Blob) {
    setBusy(true);
    setError('');
    setOcrText('');
    setProgressLabel(lang === 'zh' ? '正在准备' : 'Getting ready');
    setProgressPct(3);
    buzz('tap', vibrate);
    try {
      const text = await recognizeImage(nextBlob, (message) => {
        setProgressLabel(describeOcrProgress(message, lang));
        setProgressPct(progressValue(message));
      });
      setOcrText(text);
      const read = analyzeLabel(text, { today: todayCivil(), allergies, medicines });
      setBusy(false);
      buzz(read.alerts.length ? 'alert' : read.couldNotRead ? 'error' : 'ready', vibrate);
      say(speechOf(read));
      requestAnimationFrame(() => headingRef.current?.focus());
    } catch (caught) {
      setBusy(false);
      setError(caught instanceof Error ? caught.message : String(caught));
      buzz('error', vibrate);
    }
  }

  async function useSample(sample: Sample) {
    setActiveSample(sample.id);
    setCameraError('');
    const response = await fetch(sampleUrl(sample.file));
    const next = await response.blob();
    const alt = `${t(lang, 'demoAlt')}：${lang === 'zh' ? sample.titleZh : sample.titleEn}`;
    remember(next, sampleUrl(sample.file), alt);
    await runRead(next);
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    setActiveSample(null);
    const url = URL.createObjectURL(file);
    remember(file, url, t(lang, 'chosen'));
    void runRead(file);
  }

  async function openCamera() {
    setCameraError('');
    setGuideHint('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      setCameraOn(true);
    } catch {
      setCameraError(t(lang, 'cameraFail'));
    }
  }

  function closeCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
    setGuideHint('');
  }

  function shoot() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(video, 0, 0);
    canvas.toBlob((next) => {
      if (!next) return;
      setActiveSample(null);
      const url = URL.createObjectURL(next);
      remember(next, url, t(lang, 'chosen'));
      void runRead(next);
    }, 'image/jpeg', 0.92);
  }

  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = streamRef.current;
    void video.play();
    const session = startFramingGuide(video, {
      lang,
      onGuidance: (_guidance, hint) => setGuideHint(hint),
      onHint: (hint) => {
        stopSpeaking();
        const started = speakText(hint, lang, () => setSpeaking(false));
        setSpeaking(started);
      },
      onStable: () => {
        shoot();
        closeCamera();
      },
    });
    return () => session.stop();
  }, [cameraOn, lang]);

  function primary() {
    if (busy) return;
    if (cameraOn) {
      shoot();
      return;
    }
    if (blobRef.current) void runRead(blobRef.current);
    else fileRef.current?.click();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        stopSpeaking();
        setSpeaking(false);
        return;
      }
      if (event.key !== ' ' && event.code !== 'Space') return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || target?.isContentEditable) return;
      event.preventDefault();
      primary();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setQuestion(trimmed);
    if (isReadCommand(trimmed)) {
      primary();
      return;
    }
    if (!result) return;
    const local = answerQuestion(result, trimmed);
    const spoken = lang === 'zh' ? local.zh : local.en;
    if (local.confident) {
      setAnswer(spoken);
      setAnswerSource(t(lang, 'sourceRules'));
      say(spoken);
      return;
    }
    try {
      const chrome = await askChrome(result.normalizedText, trimmed, lang);
      if (chrome) {
        setAnswer(chrome);
        setAnswerSource(t(lang, 'sourceChrome'));
        say(chrome);
        return;
      }
    } catch {
      /* Fall through to the optional endpoint. */
    }
    if (endpoint.allowText && endpoint.baseUrl.trim()) {
      try {
        const remote = await askEndpoint(endpoint, result.normalizedText, trimmed, lang);
        setAnswer(remote);
        setAnswerSource(t(lang, 'sourceEndpoint'));
        say(remote);
        return;
      } catch (caught) {
        setAnswer(caught instanceof Error ? caught.message : spoken);
        setAnswerSource(t(lang, 'sourceEndpoint'));
        return;
      }
    }
    setAnswer(spoken);
    setAnswerSource(t(lang, 'sourceRules'));
    say(spoken);
  }

  function startVoice() {
    if (listening) {
      listenRef.current?.stop();
      setListening(false);
      return;
    }
    const handle = listenOnce(
      lang,
      (text, final) => {
        setQuestion(text);
        if (final) void ask(text);
      },
      () => setListening(false),
    );
    if (!handle) return;
    listenRef.current = handle;
    setListening(true);
  }

  async function runScene() {
    if (!blob) return;
    setSceneStatus(t(lang, 'sceneRunning'));
    try {
      const caption = await describeScene(blob, setSceneStatus);
      setScene(caption);
      setSceneStatus('');
      say(lang === 'zh' ? `场景模型说：${caption}` : `The scene model says: ${caption}`);
    } catch (caught) {
      setSceneStatus(caught instanceof Error ? caught.message : String(caught));
    }
  }

  function updateAllergies(next: string[]) {
    setAllergies(next);
    localStorage.setItem('lumen.allergies', JSON.stringify(next));
    void saveProfile({ allergies: next, medicines });
    if (ocrText) {
      const read = analyzeLabel(ocrText, { today: todayCivil(), allergies: next, medicines });
      buzz(read.alerts.length ? 'alert' : 'ready', vibrate);
      say(speechOf(read));
    }
  }

  function updateMedicines(next: string[]) {
    setMedicines(next);
    void saveProfile({ allergies, medicines: next });
    if (ocrText) {
      const read = analyzeLabel(ocrText, { today: todayCivil(), allergies, medicines: next });
      buzz(read.alerts.length ? 'alert' : 'ready', vibrate);
      say(speechOf(read));
    }
  }

  function place(slot: 'a' | 'b') {
    if (!result) return;
    const side: CompareSide = {
      title: result.title,
      normalizedText: result.normalizedText,
      expiryText: result.expiry
        ? result.expiry.status === 'expired'
          ? '已过期'
          : result.expiry.status === 'soon'
            ? `${result.expiry.days}天后到期`
            : '未过期'
        : null,
    };
    const other = slot === 'a' ? boxB : boxA;
    if (slot === 'a') setBoxA(side);
    else setBoxB(side);
    if (!other) return;
    const report = slot === 'a' ? compareMedicines(side, other) : compareMedicines(other, side);
    const spoken = lang === 'zh' ? report.speechZh : report.speechEn;
    setCompareText(spoken);
    say(spoken);
  }

  return (
    <>
      <a className="skip" href="#main">
        {t(lang, 'skip')}
      </a>
      <div className="shell">
        <header className="mast">
          <p className="brand">{t(lang, 'brand')}</p>
          <h1>{t(lang, 'headline')}</h1>
          {!online && <p className="fine">{t(lang, 'offline')}</p>}
          {!canSpeak() && <p className="fine">{t(lang, 'noSpeech')}</p>}
          <div className="toolbar">
            <button type="button" className="btn" aria-pressed={lang === 'zh'} onClick={() => setLangAndStore('zh')}>
              {t(lang, 'langZh')}
            </button>
            <button type="button" className="btn" aria-pressed={lang === 'en'} onClick={() => setLangAndStore('en')}>
              {t(lang, 'langEn')}
            </button>
            <button type="button" className="btn" aria-pressed={contrast} onClick={() => toggleContrast()}>
              {t(lang, 'contrast')}
            </button>
            <button type="button" className="btn" onClick={() => cycleScale()} aria-label={`${t(lang, 'fontNow')} ${scale}`}>
              {t(lang, 'font')} {scale}
            </button>
            <button type="button" className="btn" onClick={() => setSettingsOpen(true)}>
              {t(lang, 'settings')}
            </button>
            {install && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void install.prompt();
                  setInstall(null);
                }}
              >
                {t(lang, 'install')}
              </button>
            )}
          </div>
        </header>
        <main id="main" className="layout">
          <section aria-labelledby="capture-title">
            <h2 id="capture-title" className="sr-only">
              {t(lang, 'goReady')}
            </h2>
            <button type="button" className="go" onClick={() => primary()} disabled={busy}>
              {busy ? t(lang, 'working') : blob ? t(lang, 'goReady') : t(lang, 'goEmpty')}
            </button>
            <p className="hint">{t(lang, 'space')}</p>
            <div className="row">
              {!cameraOn ? (
                <button type="button" className="btn" onClick={() => void openCamera()}>
                  {t(lang, 'camera')}
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => closeCamera()}>
                  {t(lang, 'closeCamera')}
                </button>
              )}
              <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                {t(lang, 'upload')}
              </button>
            </div>
            <input
              ref={fileRef}
              className="sr-only"
              type="file"
              accept="image/*"
              capture="environment"
              aria-label={t(lang, 'upload')}
              onChange={(event) => onFile(event.target.files?.[0])}
            />
            {cameraError && <p className="camera-note">{cameraError}</p>}
            {cameraOn && (
              <div className="preview">
                <video ref={videoRef} muted playsInline aria-label={t(lang, 'camera')} />
                {guideHint && (
                  <p className="guide" role="status">
                    {guideHint}
                  </p>
                )}
                <button type="button" className="go" onClick={() => shoot()}>
                  {t(lang, 'shutter')}
                </button>
              </div>
            )}
            <h2>{t(lang, 'samples')}</h2>
            <ul className="samples">
              {SAMPLES.map((sample) => (
                <li key={sample.id}>
                  <button
                    type="button"
                    className="btn sample"
                    aria-pressed={activeSample === sample.id}
                    onClick={() => void useSample(sample)}
                  >
                    <img src={sampleUrl(sample.file)} alt="" />
                    <span>
                      <strong>{lang === 'zh' ? sample.titleZh : sample.titleEn}</strong>
                      <span>{lang === 'zh' ? sample.hintZh : sample.hintEn}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <ResultPanel
            lang={lang}
            result={result}
            busy={busy}
            progressLabel={progressLabel}
            progressPct={progressPct}
            error={error}
            imageUrl={imageUrl}
            imageAlt={imageAlt}
            question={question}
            answer={answer}
            answerSource={answerSource}
            scene={scene}
            sceneStatus={sceneStatus}
            speaking={speaking}
            listening={listening}
            mic={canListen()}
            onQuestion={setQuestion}
            onAsk={(text) => void ask(text)}
            onVoice={startVoice}
            onReplay={() => result && say(speechOf(result))}
            onStop={() => {
              stopSpeaking();
              setSpeaking(false);
            }}
            onScene={() => void runScene()}
            compareText={compareText}
            slotA={boxA?.title ?? null}
            slotB={boxB?.title ?? null}
            onPlace={place}
            headingRef={headingRef}
          />
        </main>
        <footer className="footer">
          <p>{t(lang, 'privacy')}</p>
        </footer>
      </div>
      <div className="sr-only" aria-live="polite">
        {busy ? progressLabel : ''}
      </div>
      <SettingsDialog
        open={settingsOpen}
        lang={lang}
        allergies={allergies}
        medicines={medicines}
        vibrate={vibrate}
        endpoint={endpoint}
        onClose={() => setSettingsOpen(false)}
        onAllergies={updateAllergies}
        onMedicines={updateMedicines}
        onVibrate={(value) => {
          setVibrate(value);
          localStorage.setItem('lumen.vibrate', value ? 'on' : 'off');
        }}
        onEndpoint={(value) => {
          setEndpoint(value);
          localStorage.setItem('lumen.endpoint', JSON.stringify(value));
        }}
      />
    </>
  );

  function setLangAndStore(next: Lang) {
    setLang(next);
    localStorage.setItem('lumen.lang', next);
    if (result) {
      const text = next === 'zh' ? result.speechZh : result.speechEn;
      stopSpeaking();
      const started = speakText(text, next, () => setSpeaking(false));
      setSpeaking(started);
    }
  }

  function toggleContrast() {
    const next = !contrast;
    setContrast(next);
    localStorage.setItem('lumen.theme', next ? 'contrast' : 'paper');
  }

  function cycleScale() {
    const next = scale === '1' ? '2' : scale === '2' ? '3' : '1';
    setScale(next);
    localStorage.setItem('lumen.scale', next);
  }
}

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };

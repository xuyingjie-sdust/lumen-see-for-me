import { detectTextBoxes } from './detect';
import { FramingBeeper, SpeechHintThrottler, hintFor, type AudioContextLike } from './audio.js';
import { computeGuidance } from './guidance.js';
import { FramingStability } from './stability.js';

export type FramingSession = {
  stop: () => void;
};

function browserAudio(): AudioContextLike | undefined {
  if (typeof AudioContext === 'undefined') return undefined;
  try {
    return new AudioContext() as unknown as AudioContextLike;
  } catch {
    return undefined;
  }
}

/** Stage-2 text boxes drive computeGuidance, spoken hints, beeps, and auto-capture. */
export function startFramingGuide(
  video: HTMLVideoElement,
  handlers: {
    lang: 'zh' | 'en';
    onGuidance: (guidance: ReturnType<typeof computeGuidance>, hint: string) => void;
    onHint: (hint: string) => void;
    onStable: () => void;
  },
): FramingSession {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const beeper = new FramingBeeper({ audioContext: browserAudio() });
  beeper.start();
  const hints = new SpeechHintThrottler({ speak: (text) => handlers.onHint(text) });
  const stability = new FramingStability();
  let stopped = false;
  let fired = false;

  const timer = window.setInterval(() => {
    if (stopped || fired || !ctx || video.readyState < 2 || video.videoWidth < 2) return;
    const width = 160;
    const height = Math.max(90, Math.round((video.videoHeight / video.videoWidth) * width));
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(video, 0, 0, width, height);
    const frame = ctx.getImageData(0, 0, width, height);
    const guidance = computeGuidance(detectTextBoxes(frame.data, width, height), width, height);
    const hint = hintFor(guidance, handlers.lang);
    handlers.onGuidance(guidance, hint);
    beeper.setScore(guidance.direction === 'none' ? 0 : guidance.score);
    hints.consider(guidance, handlers.lang);
    stability.update(guidance);
    if (stability.shouldAutoCapture()) {
      fired = true;
      beeper.stop();
      stability.reset();
      handlers.onStable();
    }
  }, 220);

  return {
    stop() {
      stopped = true;
      window.clearInterval(timer);
      beeper.stop();
    },
  };
}

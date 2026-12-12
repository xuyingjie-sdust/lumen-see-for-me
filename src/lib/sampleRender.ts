import type { CivilDate } from './dates';
import { medicineDemoLines } from './sampleDates';

const FONT = '"Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", "WenQuanYi Micro Hei", "Noto Sans SC", sans-serif';

/** Draws the demo medicine box with a date relative to today, same layout as public/samples/medicine-soon.png. */
export async function renderMedicineSample(today: CivilDate): Promise<Blob> {
  const width = 1280;
  const height = 541;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas unavailable');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#111111';
  context.lineWidth = 8;
  context.strokeRect(10, 10, width - 20, height - 20);
  context.fillStyle = '#111111';
  context.textBaseline = 'alphabetic';
  context.font = `37px ${FONT}`;
  const lines = medicineDemoLines(today);
  const baselines = [85, 147, 209, 269, 331, 392];
  lines.forEach((line, index) => context.fillText(line, 65, baselines[index] ?? 392 + (index - 5) * 61));
  context.font = `20px ${FONT}`;
  context.fillText('合成演示图', 65, 505);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('canvas export failed');
  return blob;
}

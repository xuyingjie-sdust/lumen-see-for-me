/** Longest side, in pixels, that goes to Tesseract. Larger photos are scaled down first. */
export const OCR_MAX_EDGE = 1280;

export function fitWithin(width: number, height: number, max: number): { width: number; height: number; scaled: boolean } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height, scaled: false };
  const factor = max / long;
  return { width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)), scaled: true };
}

export function ocrInputSize(width: number, height: number) {
  return fitWithin(width, height, OCR_MAX_EDGE);
}

/**
 * Tesseract reads text best when characters are roughly 20–40 px tall. A 2000 px demo label or a
 * 4000 px phone photo makes the same page read differently from run to run (a printed 克 came back
 * as %). Scale big images down first; small images are left alone.
 */
export async function prepareForOcr(blob: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    const fit = ocrInputSize(bitmap.width, bitmap.height);
    if (!fit.scaled) {
      bitmap.close();
      return blob;
    }
    const canvas = document.createElement('canvas');
    canvas.width = fit.width;
    canvas.height = fit.height;
    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return blob;
    }
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, fit.width, fit.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, fit.width, fit.height);
    bitmap.close();
    const scaled = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return scaled ?? blob;
  } catch {
    return blob;
  }
}

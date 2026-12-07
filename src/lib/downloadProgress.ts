let listener: (ratio: number) => void = () => {};

export function setDownloadProgress(fn: (ratio: number) => void): void {
  listener = fn;
}

export function reportDownload(ratio: number): void {
  listener(ratio);
}

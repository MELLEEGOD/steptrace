import type { ProgressInfo } from '@huggingface/transformers';

export type RuntimeProgress = number | 'reading' | { tokens: number };

export function trackDownloadProgress(report: (percentage: number) => void) {
  let displayed = -1;
  return (event: ProgressInfo) => {
    if (event.status !== 'progress_total' || !Number.isFinite(event.loaded) || event.loaded < 0 ||
      !Number.isFinite(event.total) || event.total <= 0) return;

    // File totals can grow as more model assets are discovered.
    const percentage = Math.min(99, Math.floor(100 * (event.loaded / event.total)));
    if (percentage <= displayed) return;
    displayed = percentage;
    report(percentage);
  };
}

import type { DeviceTier } from '../types/steptrace';
import { readScannedSteps } from '../engine/mathInput';
import { newRuntime, workerCall } from './modelRunner';
import type { RuntimeProgress } from './modelProgress';

let worker: Worker | undefined;

export async function readImage(image: Blob, tier: DeviceTier, progress: (value: RuntimeProgress) => void, signal: AbortSignal) {
  signal.throwIfAborted();
  const runtime = worker ??= newRuntime();
  let text: string;
  try {
    text = await workerCall(runtime, { action: 'ocr', image, tier }, 240000, progress, {
      signal, readingIdleTimeout: 60000,
    });
  } catch (error) {
    runtime.terminate();
    if (worker === runtime) worker = undefined;
    throw error;
  }
  const steps = readScannedSteps(text);
  if (!steps.length) throw new Error('No readable math steps.');
  return steps;
}

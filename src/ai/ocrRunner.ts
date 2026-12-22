import type { DeviceTier } from '../types/steptrace';
import { readScannedSteps } from '../engine/mathInput';
import { newRuntime, workerCall } from './modelRunner';
import type { RuntimeProgress } from './modelProgress';

let worker: Worker | undefined;

export async function readImage(image: Blob, tier: DeviceTier, progress: (value: RuntimeProgress) => void) {
  worker ??= newRuntime();
  try {
    const text = await workerCall(worker, { action: 'ocr', image, tier }, 240000, progress);
    const steps = readScannedSteps(text);
    if (!steps.length) throw new Error('No readable math steps.');
    return steps;
  } catch (error) {
    worker.terminate();
    worker = undefined;
    throw error;
  }
}

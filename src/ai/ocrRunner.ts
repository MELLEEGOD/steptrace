import type { DeviceTier } from '../types/steptrace';
import { readSteps } from '../engine/mathInput';
import { newRuntime, workerCall } from './modelRunner';

let worker: Worker | undefined;

export async function readImage(image: Blob, tier: DeviceTier, progress: (value: number) => void) {
  worker ??= newRuntime();
  try {
    const text = await workerCall(worker, { action: 'ocr', image, tier }, 240000, progress);
    const steps = readSteps(text).filter(line => /[=+*/^0-9\\]/.test(line)).slice(0, 40);
    if (!steps.length) throw new Error('No readable math steps.');
    // Some scans use aligned rows with an implied left hand side.
    return steps.map((line, index) => {
      if (!line.startsWith('=') || !index) return line;
      const lhs = steps.slice(0, index).reverse().find(step => step.includes('=') && !step.startsWith('='))?.split('=')[0];
      return lhs ? lhs + line : line;
    });
  } catch (error) {
    worker.terminate();
    worker = undefined;
    throw error;
  }
}

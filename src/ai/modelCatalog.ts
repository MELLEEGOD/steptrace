import type { DeviceTier, ModelChoice, ModelId } from '../types/steptrace';
export const models = {
  lfm25: { label: 'LFM2.5 · 350M', repository: 'onnx-community/LFM2.5-350M-ONNX', variant: 'A', purpose: 'Structured output' },
  lfmMath: { label: 'LFM2 Math · 350M', repository: 'onnx-community/LFM2-350M-Math-ONNX', variant: 'B', purpose: 'Math reasoning' },
} as const;
export const ocrRepository = 'onnx-community/GLM-OCR-ONNX';

export function selectModel(choice: ModelChoice, tier: DeviceTier): ModelId {
  return choice === 'auto' ? (tier === 'high' ? 'lfm25' : 'lfmMath') : choice;
}

import type { AttemptRecord, ErrorType } from '../types/steptrace';

const roster = ['Amara Chen', 'Elias Brooks', 'Isabel Reyes', 'Jai Patel', 'Leila Morgan', 'Miles Okafor', 'Nina Park', 'Sam Rivera'];
export const demoNames = Object.fromEntries(roster.map((name, index) => ['sample-' + index, name]));
export const demoClasses: Record<string, string> = { 'algebra-2': 'Algebra II', 'precalculus': 'Precalculus' };
const outcomes: ErrorType[] = [
  'sign_error', 'algebra', 'sign_error', 'valid', 'sign_error', 'algebra', 'domain_error', 'valid',
  'chain_rule', 'sign_error', 'valid', 'probability', 'sign_error', 'algebra', 'chain_rule', 'valid',
  'sign_error', 'domain_error', 'valid', 'probability', 'chain_rule', 'sign_error', 'valid', 'algebra',
  'sign_error', 'valid', 'chain_rule', 'sign_error', 'domain_error', 'valid',
];

export const seedAttempts: AttemptRecord[] = outcomes.map((errorType, index) => ({
  id: 'demo-' + index,
  studentId: 'sample-' + index % roster.length,
  orgId: 'demo',
  classId: index % roster.length < 4 ? 'algebra-2' : 'precalculus',
  createdAt: Date.UTC(2026, 8, 14) - index * 4_800_000,
  errorType,
  stepIndex: errorType === 'valid' ? null : (index % 3 === 0 ? 3 : 2),
  stepCount: 4,
  inputMode: index % 3 === 0 ? 'upload' : 'typed',
  presetId: null,
  deviceTier: index % 3 === 0 ? 'high' : 'constrained',
  modelId: index % 2 === 0 ? 'lfm25' : 'lfmMath',
  hintSource: errorType === 'valid' ? 'none' : index % 4 === 0 ? 'model' : 'template',
  runtimeStatus: index % 4 === 0 ? 'ready' : index % 5 === 0 ? 'unavailable' : 'idle',
  durationMs: index % 4 === 0 ? 920 + index * 27 : 14 + index * 2,
}));

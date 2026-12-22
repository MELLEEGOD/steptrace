export const errorTypes = ['sign_error', 'algebra', 'chain_rule', 'probability', 'domain_error', 'other', 'valid'] as const;
export type ErrorType = (typeof errorTypes)[number];
export type FailureType = Exclude<ErrorType, 'valid'>;
export type DeviceTier = 'high' | 'constrained';
export type ModelId = 'lfm25' | 'lfmMath';
export type ModelChoice = 'auto' | ModelId;
export type InputMode = 'typed' | 'upload' | 'camera' | 'preset';
export type HintSource = 'model' | 'targeted' | 'none';
export type RuntimeStatus = 'idle' | 'loading' | 'ready' | 'unavailable';
export type Role = 'student' | 'teacher' | 'admin';

export const errorLabels: Record<ErrorType, string> = {
  sign_error: 'Sign & distribution', algebra: 'Algebra', chain_rule: 'Chain rule',
  probability: 'Conditional probability', domain_error: 'Domain restriction',
  other: 'Other / unsupported', valid: 'Valid',
};

export type LogRule = {
  concept: 'log-cancellation' | 'log-power';
  factor: string;
  argument: string;
  factorOn: 'previous' | 'current';
};

export type Failure = {
  errorType: FailureType;
  stepIndex: number;
  conceptTag: string;
  protectedValues: string[];
  logRule?: LogRule;
};
export type DomainWarning = Failure & { errorType: 'domain_error' };
export type VerificationResult = ({ errorType: 'valid'; stepIndex: null } | Failure) & { warnings: DomainWarning[] };

export interface Hint {
  errorType: FailureType;
  stepIndex: number;
  hintQuestion: string;
  conceptTag: string;
}

export interface AttemptMetadata {
  createdAt: number;
  inputMode: InputMode;
  presetId: FailureType | null;
  stepCount: number;
  errorType: ErrorType;
  stepIndex: number | null;
  deviceTier: DeviceTier;
  modelId: ModelId;
  hintSource: 'model' | 'template' | 'none';
  runtimeStatus: RuntimeStatus;
  durationMs: number;
}

export interface AttemptRecord extends AttemptMetadata {
  id: string;
  studentId: string;
  classId: string;
  orgId: string;
}

export interface Profile {
  uid: string;
  email: string | null;
  role: Role;
  orgId: string;
  classIds: string[];
  classId: string | null;
}

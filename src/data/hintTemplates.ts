import type { Failure, FailureType, Hint } from '../types/steptrace';

const questions: Record<FailureType, string> = {
  sign_error: 'How does the factor outside the parentheses affect each term inside them?',
  algebra: 'What operation could you apply to both sides to keep the equation balanced?',
  chain_rule: 'How should the derivative of the inner function affect your derivative of the outer function?',
  probability: 'Which conditional probability belongs in the numerator, and which event are you conditioning on?',
  domain_error: 'What inputs are allowed by the original expression, and where does your chosen value fall?',
  other: 'Which rule justifies this transition, and can you write it as a smaller step?',
};

export function templateHint({ errorType, stepIndex, conceptTag }: Failure): Hint {
  return { errorType, stepIndex, conceptTag, hintQuestion: questions[errorType] };
}

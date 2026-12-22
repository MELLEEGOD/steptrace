import type { Failure, FailureType, Hint } from '../types/steptrace';

const questions: Record<FailureType, string> = {
  sign_error: 'How does the factor outside the parentheses affect each term inside them?',
  algebra: 'What operation could you apply to both sides to keep the equation balanced?',
  chain_rule: 'How should the derivative of the inner function affect your derivative of the outer function?',
  probability: 'Which conditional probability belongs in the numerator, and which event are you conditioning on?',
  domain_error: 'What inputs are allowed by the original expression, and where does your chosen value fall?',
  other: 'Which rule justifies this transition, and can you write it as a smaller step?',
};

export function targetedRule({ logRule, stepIndex }: Failure) {
  if (!logRule) return;
  const { factor, argument, factorOn, concept } = logRule;
  const step = factorOn === 'previous' ? stepIndex - 1 : stepIndex;
  return {
    context: `In step ${step}, ${factor} is outside the logarithm of ${argument}.`,
    question: concept === 'log-cancellation'
      ? 'How could you move that factor into the logarithm as an exponent before trying to cancel the logarithms?'
      : 'How does the logarithm power rule connect the outside factor to an exponent on the argument?',
  };
}

export function templateHint(failure: Failure, rule = targetedRule(failure)): Hint {
  const { errorType, stepIndex, conceptTag } = failure;
  const hintQuestion = rule ? rule.context + ' ' + rule.question : questions[errorType];
  return { errorType, stepIndex, conceptTag, hintQuestion };
}

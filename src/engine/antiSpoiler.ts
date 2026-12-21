import type { Failure, Hint } from '../types/steptrace';

function normalized(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^a-z0-9.+*/^−-]/g, '').replaceAll('−', '-');
}

export function safeQuestion(question: string, protectedValues: string[]): boolean {
  if (question !== question.trim() || question.length > 220 || !/^[^?\n\r=<>!。！？]+\?$/.test(question)) return false;
  // Model hints describe a rule in words. Digits and spelled-out answers are both excluded.
  if (/\p{N}|[\\`$+*/^≤≥≠]|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|third|quarter|negative|positive|infinity|equals?|plus|minus|squared|cubed|answer\s+is)\b/iu.test(question)) return false;
  if (/\b(?:[a-z]+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|[a-z]+illion)\b/i.test(question)) return false;
  const candidate = normalized(question);
  return protectedValues.every(value => {
    const token = normalized(value);
    if (!token) return true;
    if (token.length > 2) return !candidate.includes(token);
    return !question.toLowerCase().split(/\W+/).includes(token);
  });
}

export function parseModelHint(output: string, failure: Failure): Hint | null {
  try {
    const hint = JSON.parse(output.trim());
    if (!hint || typeof hint !== 'object' ||
      Object.keys(hint).sort().join(',') !== 'conceptTag,errorType,hintQuestion,stepIndex' ||
      hint.errorType !== failure.errorType || hint.stepIndex !== failure.stepIndex ||
      hint.conceptTag !== failure.conceptTag || typeof hint.hintQuestion !== 'string' ||
      !safeQuestion(hint.hintQuestion, failure.protectedValues)) return null;
    return hint;
  } catch {
    return null;
  }
}

import { isFunctionNode, isOperatorNode, isParenthesisNode, type MathNode } from 'mathjs';
import type { Failure } from '../types/steptrace';
import { mathInput } from './mathInput';
import { checkedParse, sameExpression } from './verifier';

function readExpression(expression: string) {
  try { return checkedParse(mathInput(expression)); } catch { return undefined; }
}

function changedExpressions(previous: string, current: string) {
  const before = previous.split('=').map(side => side.trim());
  const after = current.split('=').map(side => side.trim());
  if (before.length === 2 && after.length === 2) {
    const unchanged = (side: number) => before[side].replace(/\s/g, '') === after[side].replace(/\s/g, '');
    if (unchanged(1) && !unchanged(0)) return [before[0], after[0]];
    if (unchanged(0) && !unchanged(1)) return [before[1], after[1]];
  }
  return [previous, current];
}

function distribution(node: MathNode) {
  if (!isOperatorNode(node) || node.fn !== 'multiply') return;
  const [left, right] = node.args;
  for (const [group, factor] of [[left, right], [right, left]]) {
    if (isParenthesisNode(group) && isOperatorNode(group.content) &&
      ['add', 'subtract'].includes(group.content.fn)) return { group, factor };
  }
}

function removedPart(before: MathNode | undefined, after: MathNode | undefined, matches: (part: MathNode) => boolean) {
  return before?.filter(matches).find(part => !after?.filter(node => node.toString() === part.toString()).length);
}

function hasEquivalentRewrite(before: MathNode, after: MathNode) {
  try { return sameExpression(before, after); } catch { return false; }
}

export function buildStepHint({ errorType, conceptTag, stepIndex, logRule }: Failure, steps: readonly string[]) {
  if (logRule) {
    const { factor, argument, factorOn, concept } = logRule;
    const step = factorOn === 'previous' ? stepIndex - 1 : stepIndex;
    return {
      context: `In step ${step}, ${factor} is outside the logarithm of ${argument}.`,
      question: concept === 'log-cancellation'
        ? 'How could you move that factor into the logarithm as an exponent before trying to cancel the logarithms?'
        : 'How does the logarithm power rule connect the outside factor to an exponent on the argument?',
      topic: concept === 'log-cancellation'
        ? /^(?=.*\b(?:ln|logs?|logarithms?)\b)(?=.*\bcancel\w*\b).*\b(?:exponents?|powers?)\b/i
        : /^(?=.*\b(?:ln|logs?|logarithms?)\b).*\b(?:exponents?|powers?)\b/i,
    };
  }

  const previous = steps[stepIndex - 2];
  const current = steps[stepIndex - 1];
  const [before, after] = changedExpressions(previous, current);
  const context = `Step ${stepIndex - 1} has ${before}. Step ${stepIndex} has ${after}.`;

  if (errorType === 'probability') {
    const event = current.split('=')[0].trim();
    return { context: `Step ${stepIndex} is finding ${event}.`,
      question: 'Which event are you conditioning on in that expression, and where does its probability belong in the fraction?',
      topic: /\bcondition\w*\b/i };
  }

  if (errorType === 'chain_rule') {
    const body = previous.split('=')[1]?.trim() ?? '';
    const outer = body && readExpression(body);
    return { context: outer && isFunctionNode(outer) ? `The argument of ${outer.fn} in ${body} is ${outer.args[0]}.` : context,
      question: 'What do you get when you differentiate the inner expression, and where does that factor belong in your derivative?',
      topic: /\binner\b/i };
  }

  if (errorType === 'domain_error') {
    const definition = /^\s*[a-z][a-z0-9]*\s*=\s*[+-]?\d+(?:\.\d+)?\s*$/i.test(current)
      ? steps.slice(0, stepIndex - 1).find(step => /^\s*y\s*=/.test(step))
      : undefined;
    return { context: definition ? `The function is ${definition}. Step ${stepIndex} uses ${current}.` : context,
      question: 'What input restriction applies to the original expression, and what happens to that restriction in this step?',
      topic: /\b(?:domain|inputs?|restrict\w*|defined|allowed)\b/i };
  }

  if (errorType === 'other') {
    return { context,
      question: 'Can you write the operation that connects these two expressions as its own line so this change can be checked?',
      topic: /\b(?:operation|rewrite|intermediate)\b/i };
  }

  if (conceptTag === 'substitution') {
    return { context: `Use ${previous} to check the input in ${current}.`,
      question: 'Where should you substitute that input before simplifying the function?',
      topic: /\b(?:input|substitut\w*)\b/i };
  }

  const previousSides = previous.split('=');
  const currentSides = current.split('=');
  const equation = previousSides.length === 2 && currentSides.length === 2;
  const pairs = equation ? previousSides.map((side, index) => [side, currentSides[index]]) : [[before, after]];
  for (const [from, to] of pairs) {
    const original = readExpression(from);
    const changed = readExpression(to);
    if (!original || !changed || hasEquivalentRewrite(original, changed)) continue;
    const productNode = removedPart(original, changed, node => !!distribution(node));
    const product = productNode && distribution(productNode);
    if (product) {
      return { context: `In step ${stepIndex - 1}, ${product.factor} multiplies ${product.group}. Step ${stepIndex} shows ${to.trim()}.`,
        question: 'How should that factor affect each term inside the parentheses?',
        topic: /\b(?:each term|distribut\w*)\b/i };
    }

    if (errorType === 'sign_error') continue;
    const fraction = removedPart(original, changed, node => isOperatorNode(node) && node.fn === 'divide');
    if (isOperatorNode(fraction)) {
      return { context: `Step ${stepIndex - 1} divides by ${fraction.args[1]}. Step ${stepIndex} shows ${to.trim()}.`,
        question: equation ? 'What would multiplying by that denominator do to each side of the equation?'
          : 'What lets you cancel that denominator when simplifying the expression?',
        topic: /\b(?:denominator|fraction)\b/i };
    }

    const power = removedPart(original, changed, node => isOperatorNode(node) && node.fn === 'pow');
    if (power && !changed?.filter(node => isOperatorNode(node) && node.fn === 'pow').length) {
      return { context: `Step ${stepIndex - 1} contains ${power}. Step ${stepIndex} shows ${to.trim()}.`,
        question: equation ? 'Which operation undoes that power, and what values could satisfy it?'
          : 'Which rule lets you rewrite that power in the new form?',
        topic: /\b(?:powers?|roots?|exponents?)\b/i };
    }
  }

  if (conceptTag === 'signs') {
    return { context, question: 'Which operation accounts for the sign change between those expressions?',
      topic: /\bsigns?\b/i };
  }

  return { context,
    question: before === previous && after === current && equation
      ? 'What operation takes each side of the first equation to its new form in the next step?'
      : 'What operation changes the earlier expression into the later one, and which terms does it act on?',
    topic: /\b(?:operation|terms|sides)\b/i };
}

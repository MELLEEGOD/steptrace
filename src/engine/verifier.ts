import { derivative, isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode, parse, rationalize, simplify, type MathNode } from 'mathjs';
import type { DomainWarning, FailureType, LogRule, VerificationResult } from '../types/steptrace';
import { mathInput } from './mathInput';

const functions = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'log10', 'sqrt', 'abs', 'exp']);
const operators = new Set(['add', 'subtract', 'multiply', 'divide', 'pow', 'unaryMinus', 'unaryPlus']);
const equation = /^([^=]+)=([^=]+)$/;
const epsilon = 1e-9;
const close = (a: number, b: number) => Math.abs(a - b) <= epsilon * Math.max(1, Math.abs(a), Math.abs(b));

export function checkedParse(value: string) {
  if (value.length > 900 || !/^[\w\s.+*/^()-]+$/.test(value)) throw new Error('Unsupported expression');
  const node = parse(value);
  let count = 0;
  node.traverse((part, path, parent) => {
    if (++count > 100) throw new Error('Expression too complex');
    if (isConstantNode(part) && typeof part.value === 'number' && Number.isFinite(part.value)) return;
    if (part.type === 'ParenthesisNode') return;
    if (isSymbolNode(part) && /^[a-zA-Z][a-zA-Z0-9]*$/.test(part.name)) return;
    if (isFunctionNode(part) && isSymbolNode(part.fn) && functions.has(part.fn.name) && part.args.length === 1) return;
    if (isOperatorNode(part) && operators.has(part.fn)) {
      if (part.fn !== 'pow') return;
      const exponent = part.args[1];
      if (isConstantNode(exponent) && typeof exponent.value === 'number' && Math.abs(exponent.value) <= 20) return;
      if (!isConstantNode(exponent) && exponent.toString().length < 12) return;
    }
    throw new Error('Unsupported math node: ' + (parent ? path : part.type));
  });
  return node;
}

function symbols(node: MathNode) {
  const names = new Set<string>();
  node.traverse((part, path, parent) => {
    if (isSymbolNode(part) && !(isFunctionNode(parent) && path === 'fn') &&
      !['e', 'pi'].includes(part.name)) names.add(part.name);
  });
  return names;
}

function numberAt(node: MathNode, scope: Record<string, number> = {}): number | undefined {
  try {
    if ([...symbols(node)].some(name => !Object.hasOwn(scope, name))) return undefined;
    const value: unknown = node.evaluate(scope);
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function unwrap(node: MathNode): MathNode {
  return isParenthesisNode(node) ? unwrap(node.content) : node;
}

function positive(node: MathNode): boolean {
  const part = unwrap(node);
  const value = numberAt(part);
  if (value !== undefined) return value > 0;
  if (isFunctionNode(part) && part.fn.name === 'exp') return true;
  if (!isOperatorNode(part)) return false;
  if (part.fn === 'pow') return positive(part.args[0]);
  return (part.fn === 'multiply' || part.fn === 'divide') && part.args.every(positive);
}

function positiveFactor(node: MathNode) {
  const part = unwrap(node);
  if (!isOperatorNode(part) || part.fn !== 'multiply') return undefined;
  const [left, right] = part.args;
  if ((numberAt(left) ?? 0) > 0) return [left, right] as const;
  if ((numberAt(right) ?? 0) > 0) return [right, left] as const;
}

function logDomain(node: MathNode): MathNode {
  const product = positiveFactor(node);
  return product ? logDomain(product[1]) : unwrap(node);
}

function logName(node: MathNode) {
  const part = unwrap(node);
  return isFunctionNode(part) && ['log', 'log10'].includes(part.fn.name) ? part.fn.name : undefined;
}

function expandLog(name: string, arg: MathNode): MathNode {
  const part = unwrap(arg);
  if (isOperatorNode(part) && part.fn === 'pow' && positive(part.args[0])) {
    return parse('(' + part.args[1] + ') * (' + expandLog(name, part.args[0]) + ')');
  }
  const product = positiveFactor(part);
  if (product) return parse('(' + expandLog(name, product[0]) + ') + (' + expandLog(name, product[1]) + ')');
  return parse(name + '(' + part + ')');
}

function logForm(node: MathNode): MathNode {
  const part = node.map(logForm);
  const name = logName(part);
  const fn = unwrap(part);
  return name && isFunctionNode(fn) ? expandLog(name, fn.args[0]) : part;
}

function wrapsBothSides(logged: readonly MathNode[], original: readonly MathNode[], name: string) {
  return logged.every((node, index) => {
    const part = unwrap(node);
    return isFunctionNode(part) && part.fn.name === name && sameExpression(part.args[0], original[index]);
  });
}

function domain(node: MathNode) {
  const restrictions = new Set<string>();
  let undefinedConstant = false;
  node.traverse(part => {
    if (isFunctionNode(part) && /^(?:sqrt|asin|acos|tan|log|log10)$/.test(part.fn.name)) {
      const arg = part.args[0];
      if (logName(part) && positive(arg)) return;
      if (symbols(part).size) {
        restrictions.add(logName(part) ? 'positive ' + simplify(logDomain(arg)) : simplify(part).toString());
      }
      else if (numberAt(part) === undefined) undefinedConstant = true;
    }
    if (isOperatorNode(part) && part.fn === 'divide') {
      const denominator = part.args[1];
      if (symbols(denominator).size) restrictions.add('nonzero ' + simplify(denominator));
      else if (numberAt(denominator) === 0) undefinedConstant = true;
    }
    if (isOperatorNode(part) && part.fn === 'pow') {
      const [base, exponent] = part.args;
      const power = numberAt(exponent);
      if (!positive(base) && (power === undefined || !Number.isInteger(power) || power < 0)) {
        if (symbols(part).size) restrictions.add(simplify(part).toString());
        else if (numberAt(part) === undefined) undefinedConstant = true;
      }
      if (numberAt(base) === 0 && power !== undefined && power <= 0) undefinedConstant = true;
    }
  });
  return { key: [...restrictions].sort().join(';'), undefinedConstant };
}

function difference(a: MathNode, b: MathNode) {
  const value = simplify('(' + a + ') - (' + b + ')');
  if (numberAt(value) !== undefined) return value;
  try { return rationalize(value); } catch { return value; }
}

export function sameExpression(a: MathNode, b: MathNode) {
  const aDomain = domain(a);
  const bDomain = domain(b);
  if (aDomain.undefinedConstant || bDomain.undefinedConstant || aDomain.key !== bDomain.key) return false;
  const left = numberAt(a);
  const right = numberAt(b);
  if (left !== undefined && right !== undefined) return close(left, right);
  return numberAt(difference(a, b)) === 0;
}

function productFactors(node: MathNode): MathNode[] {
  const part = unwrap(node);
  return isOperatorNode(part) && part.fn === 'multiply' ? part.args.flatMap(productFactors) : [node];
}

function logProduct(node: MathNode) {
  const factors = productFactors(node);
  if (factors.length < 2) return;
  const index = factors.findIndex(part => logName(part));
  if (index < 0) return;
  const call = unwrap(factors[index]);
  const outside = factors.filter((_, i) => i !== index);
  if (isFunctionNode(call) && outside.every(factor => !factor.filter(part => !!logName(part)).length)) {
    return { call, factor: outside.map(part => part.toString()).join(' * '), argument: call.args[0].toString() };
  }
}

function powerOfLog(node: MathNode) {
  const part = unwrap(node);
  return isOperatorNode(part) && part.fn === 'pow' ? logName(part.args[0]) : undefined;
}

function logRuleFor(previous: MathNode, current: MathNode): LogRule | undefined {
  const before = logProduct(previous);
  if (before) {
    const { call, factor, argument } = before;
    if (sameExpression(parse('(' + argument + ') * (' + factor + ')'), current)) {
      return { concept: 'log-cancellation', factor, argument, factorOn: 'previous' };
    }
    if ((logName(current) ?? powerOfLog(current)) === call.fn.name &&
      !sameExpression(logForm(previous), logForm(current))) {
      return { concept: 'log-power', factor, argument, factorOn: 'previous' };
    }
  }
  const after = logProduct(current);
  if (after && (logName(previous) ?? powerOfLog(previous)) === after.call.fn.name &&
    !sameExpression(logForm(previous), logForm(current))) {
    return { concept: 'log-power', factor: after.factor, argument: after.argument, factorOn: 'current' };
  }
}

function equality(line: string) {
  const parts = equation.exec(line);
  if (!parts) throw new Error('Expected an equation');
  return [checkedParse(parts[1]), checkedParse(parts[2])] as const;
}

function residual([left, right]: readonly [MathNode, MathNode]) {
  return difference(left, right);
}

function domainKey(parts: readonly MathNode[]) {
  const combined = new Set(parts.flatMap(node => domain(node).key.split(';')).filter(Boolean));
  return [...combined].sort().join(';');
}

function scalarMultiple(a: MathNode, b: MathNode): boolean {
  if (numberAt(a) === 0 || numberAt(b) === 0) return numberAt(a) === 0 && numberAt(b) === 0;
  const names = [...new Set([...symbols(a), ...symbols(b)])];
  // Sample only to choose a candidate scale. A symbolic zero difference is required to prove it.
  for (const sample of [0, 1, -1, 2, 3]) {
    const scope = Object.fromEntries(names.map((name, index) => [name, sample + index]));
    const left = numberAt(a, scope);
    const right = numberAt(b, scope);
    if (left === undefined || right === undefined || right === 0 || left === 0) continue;
    const ratio = left / right;
    if (!Number.isFinite(ratio) || Math.abs(ratio) < epsilon || Math.abs(ratio) > 1 / epsilon) continue;
    if (numberAt(difference(a, parse('(' + ratio + ') * (' + b + ')'))) === 0) return true;
  }
  return false;
}

const functionLine = /^([a-zA-Z]\w*)('?)\(\s*([^()]+)\s*\)\s*=\s*(.+)$/;
const probabilityTerm = /P\s*\(\s*([A-Z][A-Za-z0-9]*)\s*(?:\|\s*([A-Z][A-Za-z0-9]*)\s*)?\)/g;
const probabilityKey = (a: string, b?: string) => 'prob' + a.length + a + (b ?? '');
type Decision = { type: FailureType; concept: string; expected?: string; logRule?: LogRule } | null;
const broken = (type: FailureType, concept: string, expected?: string): Decision => ({ type, concept, expected });
const brokenLog = (logRule: LogRule): Decision => ({ type: 'algebra', concept: logRule.concept, logRule });

function probability(previous: string, current: string): Decision {
  const scope: Record<string, number> = {};
  for (const line of previous.split(',')) {
    const [lhs, rhs] = line.split('=');
    const term = [...lhs.matchAll(probabilityTerm)][0];
    if (!term || !rhs || /\bP\s*\(/.test(rhs)) continue;
    const value = numberAt(checkedParse(rhs));
    if (value !== undefined && value >= 0 && value <= 1) scope[probabilityKey(term[1], term[2])] = value;
  }
  const [lhs, rhs] = current.split('=');
  const term = [...lhs.matchAll(probabilityTerm)][0];
  if (!term || !rhs) return broken('probability', 'bayes-rule');
  const [, a, b] = term;
  const denominator = b && scope[probabilityKey(b)];
  const known = scope[probabilityKey(a, b)];
  const expected = known ?? (denominator ? scope[probabilityKey(b, a)] * scope[probabilityKey(a)] / denominator : NaN);
  const actual = numberAt(checkedParse(rhs.replace(probabilityTerm, (_, x, y) => probabilityKey(x, y))), scope);
  if (!Number.isFinite(expected)) return broken('probability', 'bayes-rule');
  return actual !== undefined && actual >= 0 && actual <= 1 && close(actual, expected)
    ? null : broken('probability', 'bayes-rule', String(expected));
}

function compare(previous: string, current: string, earlier: string[]): Decision {
  if (/\bP\s*\(/.test(previous) || /\bP\s*\(/.test(current)) {
    const original = earlier.find(line => /\bP\s*\(/.test(line) && line.includes(','));
    return probability(original && original !== previous ? original + ',' + previous : previous, current);
  }

  const beforeFunction = functionLine.exec(previous);
  const afterFunction = functionLine.exec(current);
  if (beforeFunction && afterFunction && beforeFunction[1] === afterFunction[1] && !functions.has(beforeFunction[1])) {
    const [, , beforePrime, variable, expression] = beforeFunction;
    const [, , afterPrime, argument, answer] = afterFunction;
    if (/^[a-zA-Z]\w*$/.test(variable)) {
      const before = checkedParse(expression);
      const after = checkedParse(answer);
      if (!beforePrime && afterPrime && variable === argument) {
        const expected = derivative(before, variable);
        return sameExpression(expected, after) ? null : broken('chain_rule', 'chain-rule', expected.toString());
      }
      if (beforePrime === afterPrime) {
        const at = numberAt(checkedParse(argument));
        if (at !== undefined) {
          const value = numberAt(before, { [variable]: at });
          if (value === undefined) return broken('domain_error', 'function-domain');
          const actual = numberAt(after);
          return actual !== undefined && close(actual, value) ? null : broken('algebra', 'substitution', String(value));
        }
        if (variable === argument) return sameExpression(before, after) ? null : broken('algebra', 'equivalence');
      }
    }
  }

  const assignment = /^\s*([a-zA-Z]\w*)\s*=\s*([^=]+)$/.exec(current);
  const definition = earlier.find(line => /^\s*y\s*=/.test(line));
  if (assignment && definition) {
    const [, variable, value] = assignment;
    const expression = checkedParse(definition.split('=')[1]);
    const at = numberAt(checkedParse(value));
    if (at !== undefined && symbols(expression).size === 1 && symbols(expression).has(variable)) {
      return numberAt(expression, { [variable]: at }) !== undefined ? null : broken('domain_error', 'function-domain');
    }
    const given = /^\s*([a-zA-Z]\w*)\s*=\s*([^=]+)$/.exec(previous);
    if (given && variable === 'y') {
      const input = numberAt(checkedParse(given[2]));
      if (input !== undefined && symbols(expression).has(given[1])) {
        const expected = numberAt(expression, { [given[1]]: input });
        if (expected === undefined) return broken('domain_error', 'function-domain');
        return at !== undefined && close(at, expected) ? null : broken('algebra', 'substitution', String(expected));
      }
    }
  }

  if (!previous.includes('=') && !current.includes('=')) {
    const parts = [checkedParse(previous), checkedParse(current)] as const;
    if (parts.some(node => domain(node).undefinedConstant)) return broken('domain_error', 'function-domain');
    if (sameExpression(...parts)) return null;
    const rule = logRuleFor(...parts);
    return rule ? brokenLog(rule) : broken('algebra', 'equivalence', parts[0].toString());
  }

  if (!previous.includes('=') || !current.includes('=')) return broken('other', 'justify-transition');
  const before = equality(previous);
  const after = equality(current);
  if ([...before, ...after].some(node => domain(node).undefinedConstant)) {
    return broken('domain_error', 'function-domain');
  }
  // One positive side of an equation makes the other side positive as well.
  // Compare the transformed equation symbolically, including its factored log form.
  for (const name of ['log', 'log10']) {
    if (wrapsBothSides(after, before, name)) return before.some(positive) ? null : broken('domain_error', 'function-domain');
    if (wrapsBothSides(before, after, name)) return after.some(positive) ? null : broken('domain_error', 'function-domain');
    if (after.some(positive) && before.some(node => node.filter(part => logName(part) === name).length > 0)) {
      const logged = difference(expandLog(name, after[0]), expandLog(name, after[1]));
      if (sameExpression(residual([logForm(before[0]), logForm(before[1])]), logged)) return null;
    }
  }
  const left = residual([logForm(before[0]), logForm(before[1])]);
  const right = residual([logForm(after[0]), logForm(after[1])]);
  if (sameExpression(left, right) || scalarMultiple(left, right)) {
    return domainKey(before) === domainKey(after) ? null : broken('domain_error', 'function-domain');
  }

  const rule = logRuleFor(before[0], after[0]) ?? logRuleFor(before[1], after[1]);
  if (rule) return brokenLog(rule);

  const beforeValue = numberAt(before[1]);
  const afterValue = numberAt(after[1]);
  const leftChange = numberAt(difference(after[0], before[0]));
  const expected = beforeValue !== undefined && leftChange !== undefined ? String(beforeValue + leftChange) : undefined;
  const distribution = /\d\s*\([^()]*-/.test(previous) && !/\d\s*\([^()]*-/.test(current);
  const signChange = beforeValue !== undefined && afterValue !== undefined && beforeValue !== 0 && close(beforeValue, -afterValue);
  return distribution || signChange
    ? broken('sign_error', distribution ? 'distribution' : 'signs', expected)
    : broken('algebra', 'equivalence', expected);
}

export function verifySteps(steps: string[]): VerificationResult {
  const normalized: string[] = [];
  const warnings: DomainWarning[] = [];
  const rhs = steps.at(-1)?.split('=').at(-1)?.trim() ?? '';
  for (let index = 1; index < steps.length; index++) {
    let result: Decision;
    try {
      if (!normalized.length) normalized.push(mathInput(steps[0]));
      normalized.push(mathInput(steps[index]));
      result = compare(normalized[index - 1], normalized[index], normalized.slice(0, index));
    } catch {
      result = broken('other', 'justify-transition');
    }
    if (result?.type === 'domain_error') {
      warnings.push({
        errorType: result.type, stepIndex: index + 1, conceptTag: result.concept,
        protectedValues: rhs ? [rhs] : [],
      });
    } else if (result) {
      return {
        errorType: result.type, stepIndex: index + 1, conceptTag: result.concept,
        protectedValues: [rhs, result.expected ?? ''].filter(Boolean),
        ...(result.logRule && { logRule: result.logRule }),
        warnings,
      };
    }
  }
  return { errorType: 'valid', stepIndex: null, warnings };
}

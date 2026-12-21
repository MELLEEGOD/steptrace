import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presets } from '../src/data/presets';
import { templateHint } from '../src/data/hintTemplates';
import { seedAttempts } from '../src/data/seedAttempts';
import { parseModelHint, safeQuestion } from '../src/engine/antiSpoiler';
import { readScannedSteps, readSteps } from '../src/engine/mathInput';
import { verifySteps } from '../src/engine/verifier';
import { aggregateAttempts } from '../src/services/aggregator';

test('all canonical presets stop at step two and yield a safe question', () => {
  for (const preset of presets) {
    const result = verifySteps(preset.steps);
    assert.equal(result.errorType, preset.id);
    assert.equal(result.stepIndex, 2);
    if (result.errorType === 'valid') continue;
    const template = templateHint(result);
    assert.ok(safeQuestion(template.hintQuestion, result.protectedValues), preset.id);
    assert.deepEqual(parseModelHint(JSON.stringify(template), result), template);
    for (const hintQuestion of ['Is x = 8?', 'Is the answer eight?', 'Could it be seventeen?', 'Try this? Is it right?', 'What term?\n',
      'a'.repeat(220) + '?']) {
      assert.equal(parseModelHint(JSON.stringify({ ...template, hintQuestion }), result), null);
    }
    assert.equal(parseModelHint(JSON.stringify({ ...template, stepIndex: 3 }), result), null);
    assert.equal(parseModelHint(JSON.stringify({ ...template, extra: 'no' }), result), null);
  }
});

test('corrections advance the failure and unlock downstream steps', () => {
  const fixed = [
    ['2(x - 3) = 10', '2x - 6 = 10', '2x = 16', 'x = 8'],
    ['(x + 4) / 4 = 3', 'x + 4 = 12', 'x = 8'],
    ['f(x) = sin(3x^2)', "f'(x) = 6x * cos(3x^2)", "f'(1) = 6 * cos(3)"],
    [presets[3].steps[0], 'P(A|B) = (P(B|A) * P(A)) / P(B)', 'P(A|B) = 0.4'],
    ['y = arcsin(x)', 'x = 0.5', 'y = arcsin(0.5)'],
  ];
  for (const steps of fixed) assert.equal(verifySteps(steps).errorType, 'valid', steps.join('\n'));
  assert.equal(verifySteps([fixed[0][0], fixed[0][1], ...presets[0].steps.slice(2)]).stepIndex, 3);
});

test('custom operations, LaTeX, and unsupported transitions', () => {
  assert.equal(verifySteps(['4x - 8 = 12', '4x = 4', 'x = 1', 'x + 1 = 2']).stepIndex, 2);
  assert.equal(verifySteps(['x^2 = 4', 'x = 2']).stepIndex, 2);
  assert.equal(verifySteps(['x / x = 1', '1 = 1']).errorType, 'domain_error');
  assert.equal(verifySteps(['x = 2', 'x = random()']).errorType, 'other');
  const steps = readSteps(String.raw`\begin{aligned} \frac{x+4}{4}&=3\\x+4&=12\\x&=8\end{aligned}`);
  assert.equal(steps.length, 3);
  assert.equal(verifySteps(steps).errorType, 'valid');
});

test('GLM-OCR array formatting yields editable math rows', () => {
  const text = String.raw`\begin{array}{l} 2 (x - 3) = 1 0\\2 x - 3 = 1 0\\2 x = 1 3\end{array}`;
  const steps = readScannedSteps(text);
  assert.deepEqual(steps, ['2 (x - 3) = 10', '2 x - 3 = 10', '2 x = 13']);
  assert.equal(verifySteps(steps).errorType, 'sign_error');
});

test('demo dataset and local aggregation under one second for 500 records', () => {
  const demo = aggregateAttempts(seedAttempts);
  assert.equal(demo.attempts, 30);
  assert.equal(demo.students.length, 8);
  assert.equal(demo.classes.length, 2);
  assert.equal(demo.weaknesses[0].type, 'sign_error');
  const records = Array.from({ length: 500 }, (_, i) => seedAttempts[i % seedAttempts.length]);
  const start = performance.now();
  assert.equal(aggregateAttempts(records).attempts, 500);
  const duration = performance.now() - start;
  console.log('500-record aggregation: ' + duration.toFixed(2) + ' ms');
  assert.ok(duration < 1000);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getHint, workerCall } from '../src/ai/modelRunner';
import { trackDownloadProgress } from '../src/ai/modelProgress';
import { InputPanel } from '../src/components/InputPanel';
import { StepDiffView } from '../src/components/StepDiffView';
import { presets } from '../src/data/presets';
import { seedAttempts } from '../src/data/seedAttempts';
import { parseModelHint, safeQuestion } from '../src/engine/antiSpoiler';
import { readScannedSteps, readSteps } from '../src/engine/mathInput';
import { buildStepHint } from '../src/engine/stepHint';
import { verifySteps } from '../src/engine/verifier';
import { aggregateAttempts } from '../src/services/aggregator';

class TestWorker extends EventTarget {
  requestId?: number;

  postMessage(request: { requestId: number }) {
    this.requestId = request.requestId;
  }

  reply(data: object) {
    this.dispatchEvent(new MessageEvent('message', { data: { ...data, requestId: this.requestId } }));
  }
}

test('photo OCR keeps waiting while output advances and times out when recognition stalls', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const runtime = new TestWorker();
  const updates: unknown[] = [];
  const reading = workerCall(runtime as unknown as Worker, { action: 'ocr' }, 100, update => updates.push(update),
    { readingIdleTimeout: 60 });
  const timedOut = assert.rejects(reading, { name: 'TimeoutError', message: 'Photo reading stopped making progress.' });
  t.mock.timers.tick(90);
  runtime.reply({ progress: 'reading' });
  t.mock.timers.tick(40);
  runtime.reply({ progress: { tokens: 1 } });
  t.mock.timers.tick(40);
  runtime.reply({ progress: { tokens: 2 } });
  assert.deepEqual(updates, ['reading', { tokens: 1 }, { tokens: 2 }]);
  t.mock.timers.tick(60);
  await timedOut;
  runtime.reply({ progress: { tokens: 3 } });
  assert.equal(updates.length, 3);
});

test('photo OCR can be stopped and ignores later worker messages', async () => {
  const runtime = new TestWorker();
  const scan = new AbortController();
  const updates: unknown[] = [];
  const reading = workerCall(runtime as unknown as Worker, { action: 'ocr' }, 1000, update => updates.push(update),
    { signal: scan.signal, readingIdleTimeout: 60 });
  runtime.reply({ progress: 'reading' });
  scan.abort();
  await assert.rejects(reading, { name: 'AbortError' });
  runtime.reply({ progress: { tokens: 1 } });
  runtime.reply({ text: 'x = 2' });
  assert.deepEqual(updates, ['reading']);

  const html = renderToStaticMarkup(createElement(InputPanel, {
    text: '', mode: 'upload', presetId: null, busy: true, ocrLoading: true, progress: { tokens: 8 }, notice: '',
    photo: 'blob:sample', onMode() {}, onText() {}, onPreset() {}, onPhoto() {}, onStopReading() {},
  }));
  assert.match(html, /Reading photo locally · 8 tokens read/);
  assert.match(html, /<button[^>]+>Stop reading<\/button>/);
});

test('model download progress ignores per-file resets and reports increasing whole percentages', () => {
  const percentages: number[] = [];
  const track = trackDownloadProgress(value => percentages.push(value));
  const file = { status: 'progress' as const, name: 'OCR', file: 'first.onnx' };
  const total = { status: 'progress_total' as const, name: 'OCR', progress: 0, files: {} };

  track({ ...total, loaded: 0, total: 0 });
  track({ ...file, loaded: 80, total: 100, progress: 80 });
  track({ ...total, loaded: 80, total: 200 });
  track({ ...file, file: 'second.onnx', loaded: 12, total: 100, progress: 12 });
  track({ ...total, loaded: 92, total: 300 });
  track({ ...total, loaded: 151, total: 300 });
  track({ ...total, loaded: 152, total: 300 });
  track({ ...total, loaded: 300, total: 300 });

  assert.deepEqual(percentages, [40, 50, 99]);
});

test('all canonical presets stop at step two and yield a safe, step-specific hint offline', async () => {
  const evidence = {
    sign_error: /2 multiplies \(x - 3\).*2x - 3/,
    algebra: /divides by 4.*x \+ 1/,
    chain_rule: /argument of sin.*3x\^2/,
    probability: /finding P\(A\|B\)/,
    domain_error: /arcsin\(x\).*x = 1\.5/,
  };
  for (const preset of presets) {
    const verification = verifySteps(preset.steps);
    const result = preset.id === 'domain_error' ? verification.warnings[0] : verification;
    assert.equal(result.errorType, preset.id);
    assert.equal(result.stepIndex, 2);
    assert.ok(result.errorType !== 'valid' && result.errorType !== 'other');
    const { hint, hintSource } = await getHint(result, preset.steps, 'lfmMath', 'constrained');
    assert.equal(hintSource, 'targeted');
    assert.match(hint.hintQuestion, evidence[result.errorType]);
    const { question } = buildStepHint(result, preset.steps);
    const refinement = { ...hint, hintQuestion: question };
    assert.ok(safeQuestion(question, result.protectedValues), preset.id);
    assert.deepEqual(parseModelHint(JSON.stringify(refinement), result), refinement);
    for (const hintQuestion of ['Is x = 8?', 'Is the answer eight?', 'Could it be seventeen?', 'Try this? Is it right?', 'What term?\n',
      'a'.repeat(220) + '?']) {
      assert.equal(parseModelHint(JSON.stringify({ ...refinement, hintQuestion }), result), null);
    }
    assert.equal(parseModelHint(JSON.stringify({ ...refinement, stepIndex: 3 }), result), null);
    assert.equal(parseModelHint(JSON.stringify({ ...refinement, extra: 'no' }), result), null);
  }
});

test('custom failures get guidance about the exact transition without using later steps', async () => {
  for (const { steps, evidence, question } of [
    { steps: ['3(x + 7) = 12', '3x + 7 = 12'], evidence: /3 multiplies \(x \+ 7\).*3x \+ 7/, question: /each term/ },
    { steps: ['x^2 = 4', 'x = 2'], evidence: /contains x \^ 2.*shows x/, question: /undoes that power/ },
    { steps: ['x + 2 = 9', 'x + 2 = 8'], evidence: /has 9.*has 8/, question: /operation/ },
    { steps: ['x = 2', 'x = random()', 'later = 314159'], evidence: /has 2.*has random\(\)/, question: /own line/ },
    { steps: ['2(x - 3) = 10', '2x - 6 = 11'], evidence: /10.*11/, question: /operation/ },
  ]) {
    const result = verifySteps(steps);
    assert.ok(result.errorType !== 'valid');
    const { hint, hintSource } = await getHint(result, steps, 'lfmMath', 'constrained');
    assert.equal(hintSource, 'targeted');
    assert.match(hint.hintQuestion, evidence);
    assert.match(hint.hintQuestion, question);
    assert.doesNotMatch(hint.hintQuestion, /314159/);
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
  assert.equal(verifySteps(['x / x = 1', '1 = 1']).warnings[0]?.errorType, 'domain_error');
  assert.equal(verifySteps(['x = 2', 'x = random()']).errorType, 'other');
  const steps = readSteps(String.raw`\begin{aligned} \frac{x+4}{4}&=3\\x+4&=12\\x&=8\end{aligned}`);
  assert.equal(steps.length, 3);
  assert.equal(verifySteps(steps).errorType, 'valid');
});

test('log derivation gets a targeted cancellation hint for the algebra break at step nine', async () => {
  const steps = readSteps(String.raw`2^x = 4x
\ln 2^x = \ln 4x
x \ln 2 = \ln 4x
x \ln 2 = \ln 4 + \ln x
x \ln 2 - \ln 4 = \ln x
x \ln 2 - \ln 2^2 = \ln x
x \ln 2 - 2 \ln 2 = \ln x
\ln 2(x - 2) = \ln x
2(x - 2) = x
2x - 4 = x
2x - x = 4
x = 4`);
  const prefix = verifySteps(steps.slice(0, 8));
  assert.equal(prefix.stepIndex, null);
  assert.deepEqual(prefix.warnings, []);
  assert.deepEqual(verifySteps([steps[0], String.raw`\log 2^{x} = \log 4 x`]).warnings, []);

  const result = verifySteps(steps);
  assert.equal(result.errorType, 'algebra');
  assert.equal(result.stepIndex, 9);
  if (result.errorType !== 'algebra') throw new Error('Expected an algebra failure');
  const { hint, hintSource, runtimeStatus } = await getHint(result, steps, 'lfmMath', 'constrained');
  assert.equal(hintSource, 'targeted');
  assert.equal(runtimeStatus, 'idle');
  assert.match(hint.hintQuestion, /\(x - 2\) is outside the logarithm of 2/);
  assert.match(hint.hintQuestion, /exponent.*cancel the logarithms/);
  assert.doesNotMatch(hint.hintQuestion, /keep the equation balanced/);
  const html = renderToStaticMarkup(createElement(StepDiffView, {
    steps, result, hint, hintSource, busy: false, checking: false, onEdit() {}, onDebug() {},
  }));
  assert.match(html, /STEP-SPECIFIC/);
  assert.doesNotMatch(html, /RULE TEMPLATE/);
  const statuses = Array.from(html.matchAll(/class="step-row step-(\w+)"/g), match => match[1]);
  assert.deepEqual(statuses, [...Array(8).fill('valid'), 'failed', ...Array(3).fill('locked')]);
  assert.equal(verifySteps([...steps.slice(0, 8), '2^(x - 2) = x']).stepIndex, null);
  assert.equal(verifySteps(['ln(2(x - 2)) = ln x', steps[8]]).stepIndex, null);
});

test('incorrect power rewrites get a log power hint in either direction', () => {
  for (const steps of [
    ['3 * log(2) = x', 'log(2 * 3) = x'],
    [String.raw`\log(2^3) = x`, String.raw`2 \log(3) = x`],
  ]) {
    const result = verifySteps(steps);
    assert.equal(result.errorType, 'algebra');
    assert.ok('conceptTag' in result);
    assert.equal(result.conceptTag, 'log-power');
    assert.match(buildStepHint(result, steps).question, /logarithm power rule/);
  }
  assert.equal(verifySteps(['3 * log(2) = x', 'log(2^3) = x']).errorType, 'valid');
  const unrelated = verifySteps(['3 * log(2) = x', 'log(2^3) = x + 1']);
  assert.ok('conceptTag' in unrelated);
  assert.equal(unrelated.conceptTag, 'equivalence');
});

test('a log domain warning stays visible while verification continues', () => {
  const steps = ['x = y', 'ln x = ln y', 'ln x + 1 = ln y + 1', 'ln x = ln y + 2'];
  const result = verifySteps(steps);
  assert.deepEqual(result.warnings.map(warning => warning.stepIndex), [2]);
  assert.equal(result.stepIndex, 4);
  const html = renderToStaticMarkup(createElement(StepDiffView, {
    steps, result, hint: null, hintSource: 'none', busy: false, checking: false, onEdit() {}, onDebug() {},
  }));
  assert.match(html, /Domain restriction warning/);
  assert.doesNotMatch(html, /step-locked/);
  const warningOnly = verifySteps(['ln x = ln y', 'x = y']);
  assert.equal(warningOnly.stepIndex, null);
  assert.equal(warningOnly.warnings[0]?.stepIndex, 2);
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

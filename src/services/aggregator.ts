import { errorTypes, type AttemptRecord, type DeviceTier, type ErrorType, type FailureType, type ModelId } from '../types/steptrace';

const failures = errorTypes.filter(type => type !== 'valid');
const emptyErrors = () => Object.fromEntries(failures.map(type => [type, 0])) as Record<FailureType, number>;
const ranked = (counts: Record<FailureType, number>) => failures
  .filter(type => counts[type] > 0)
  .map(type => ({ type, count: counts[type] }))
  .sort((left, right) => right.count - left.count || left.type.localeCompare(right.type));

export interface StudentTrouble {
  id: string;
  name: string;
  classes: string[];
  attempts: number;
  errors: number;
  trouble: ReturnType<typeof ranked>;
  latest: number;
}
interface Summary {
  attempts: number;
  errors: number;
  modelHints: number;
  templateHints: number;
  unavailable: number;
  ready: number;
  loading: number;
  idle: number;
  durationMs: number;
  breakdown: Record<FailureType, number>;
}
const emptySummary = (): Summary => ({
  attempts: 0, errors: 0, modelHints: 0, templateHints: 0, unavailable: 0, ready: 0, loading: 0,
  idle: 0, durationMs: 0, breakdown: emptyErrors(),
});

function add(summary: Summary, record: AttemptRecord) {
  summary.attempts++;
  summary[record.runtimeStatus]++;
  summary.durationMs += record.durationMs;
  if (record.errorType !== 'valid') {
    summary.errors++;
    summary.breakdown[record.errorType]++;
  }
  if (record.hintSource === 'model') summary.modelHints++;
  if (record.hintSource === 'template') summary.templateHints++;
}

export function aggregateAttempts(records: AttemptRecord[], names: Record<string, string> = {}) {
  const classSummary = emptySummary();
  const students = new Map<string, { summary: Summary; classes: Set<string>; latest: number }>();
  const classes = new Map<string, Summary>();
  const devices: Record<DeviceTier, number> = { high: 0, constrained: 0 };
  const variants: Record<ModelId, Summary> = { lfm25: emptySummary(), lfmMath: emptySummary() };

  for (const record of records) {
    let student = students.get(record.studentId);
    if (!student) {
      student = { summary: emptySummary(), classes: new Set(), latest: 0 };
      students.set(record.studentId, student);
    }
    const group = classes.get(record.classId) ?? emptySummary();
    classes.set(record.classId, group);
    student.classes.add(record.classId);
    student.latest = Math.max(student.latest, record.createdAt);
    devices[record.deviceTier]++;
    add(student.summary, record);
    add(group, record);
    add(classSummary, record);
    add(variants[record.modelId], record);
  }

  const roster: StudentTrouble[] = [...students].map(([id, { summary, classes, latest }]) => ({
    id, name: names[id] || id, classes: [...classes].sort(), attempts: summary.attempts,
    errors: summary.errors, trouble: ranked(summary.breakdown), latest,
  }));

  return {
    ...classSummary,
    weaknesses: ranked(classSummary.breakdown),
    students: roster,
    devices,
    variants,
    classes: [...classes].sort(([a], [b]) => a.localeCompare(b)).map(([id, summary]) => ({ id, ...summary, weaknesses: ranked(summary.breakdown) })),
  };
}

export function percentage(count: number, total: number) {
  return total ? Math.round(count * 100 / total) : 0;
}

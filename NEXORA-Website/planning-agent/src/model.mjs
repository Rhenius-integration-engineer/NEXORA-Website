// Data model for planning items: tasks, ideas and plans.
import { randomBytes } from 'node:crypto';

export const KINDS = ['task', 'idea', 'plan'];
export const STATUSES = ['open', 'done'];
export const DEFAULT_IMPACT = 3;
export const DEFAULT_ESTIMATE_MINUTES = 30;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function newId() {
  return randomBytes(3).toString('hex');
}

export function createItem({
  title,
  kind = 'task',
  due = null,
  estimateMinutes = null,
  impact = null,
  tags = [],
  steps = [],
  now = new Date(),
} = {}) {
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) throw new Error('Title is required.');
  if (!KINDS.includes(kind)) throw new Error(`Unknown kind "${kind}". Use: ${KINDS.join(', ')}.`);

  const finalImpact = impact ?? DEFAULT_IMPACT;
  if (!Number.isInteger(finalImpact) || finalImpact < 1 || finalImpact > 5) {
    throw new Error('Impact must be a whole number from 1 to 5.');
  }
  if (due !== null && !DATE_RE.test(due)) throw new Error(`Due date must be YYYY-MM-DD, got "${due}".`);
  if (estimateMinutes !== null && (!Number.isInteger(estimateMinutes) || estimateMinutes <= 0)) {
    throw new Error('Estimate must be a positive number of minutes.');
  }

  const stamp = now.toISOString();
  return {
    id: newId(),
    title: cleanTitle,
    kind,
    status: 'open',
    due,
    estimateMinutes,
    impact: finalImpact,
    tags: [...new Set(tags)],
    steps: steps.map((text) => ({ text, done: false })),
    createdAt: stamp,
    updatedAt: stamp,
    doneAt: null,
  };
}

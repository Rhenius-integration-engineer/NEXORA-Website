// Scoring, daily planning and review logic. All functions are pure so they are easy to test.
import { DEFAULT_ESTIMATE_MINUTES } from './model.mjs';

export const DEFAULT_BUDGET_MINUTES = 240;
const DAY_MS = 864e5;

function startOfDay(now) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

// Whole days from today to the due date (negative = overdue).
export function daysUntil(due, now = new Date()) {
  const [y, m, d] = due.split('-').map(Number);
  const dueDate = new Date(y, m - 1, d);
  return Math.round((dueDate - startOfDay(now)) / DAY_MS);
}

export function urgency(item, now = new Date()) {
  if (!item.due) return 0;
  const days = daysUntil(item.due, now);
  if (days < 0) return 6;
  if (days <= 1) return 5;
  if (days <= 3) return 4;
  if (days <= 7) return 3;
  if (days <= 14) return 2;
  return 1;
}

// Impact matters most; urgency breaks ties in favour of what is due soon.
export function score(item, now = new Date()) {
  return item.impact * 2 + urgency(item, now);
}

export function todaysPlan(items, { minutes = DEFAULT_BUDGET_MINUTES, now = new Date() } = {}) {
  const candidates = items
    .filter((i) => i.kind === 'task' && i.status === 'open')
    .map((item) => ({
      item,
      score: score(item, now),
      cost: item.estimateMinutes ?? DEFAULT_ESTIMATE_MINUTES,
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.cost - b.cost ||
        a.item.createdAt.localeCompare(b.item.createdAt),
    );

  const picked = [];
  let used = 0;
  for (const c of candidates) {
    if (used + c.cost <= minutes) {
      picked.push(c);
      used += c.cost;
    }
  }
  return { picked, used, budget: minutes, notFitting: candidates.length - picked.length };
}

export function review(items, now = new Date()) {
  const findings = [];
  for (const item of items.filter((i) => i.status === 'open')) {
    const ageDays = (now - Date.parse(item.createdAt)) / DAY_MS;

    if (item.due && daysUntil(item.due, now) < 0) {
      findings.push({ item, reason: `overdue by ${-daysUntil(item.due, now)} day(s)` });
    }
    if (item.kind === 'task' && !item.due && item.impact >= 4) {
      findings.push({ item, reason: 'high impact but no due date: schedule it' });
    }
    if (item.kind === 'task' && !item.due && ageDays > 14) {
      findings.push({ item, reason: `open for ${Math.floor(ageDays)} days with no due date: do it, schedule it or drop it` });
    }
    if (item.kind === 'idea' && ageDays > 30) {
      findings.push({ item, reason: 'idea older than 30 days: promote it to a task or drop it' });
    }
    if (item.kind === 'plan' && item.steps.length > 0 && item.steps.every((s) => s.done)) {
      findings.push({ item, reason: 'all steps done: mark the plan as done' });
    }
  }
  return findings;
}

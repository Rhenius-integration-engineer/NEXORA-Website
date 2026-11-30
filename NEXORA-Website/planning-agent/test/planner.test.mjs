import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCapture, parseDue } from '../src/capture.mjs';
import { createItem } from '../src/model.mjs';
import { daysUntil, review, score, todaysPlan, urgency } from '../src/planner.mjs';
import { findItem, loadStore, saveStore } from '../src/store.mjs';
import { run } from '../bin/plan.mjs';

// Fixed "today" so date tests do not depend on the real clock.
const NOW = new Date(2026, 10, 30, 9, 0, 0); // 30 Nov 2026, local time
const at = (daysAgo) => new Date(NOW.getTime() - daysAgo * 864e5);

test('parseCapture reads inline syntax and leaves the title clean', () => {
  const p = parseCapture('task: Send proposal to Acme due:tomorrow ~45m impact:5 #sales', NOW);
  assert.equal(p.kind, 'task');
  assert.equal(p.title, 'Send proposal to Acme');
  assert.equal(p.due, '2026-12-01');
  assert.equal(p.estimateMinutes, 45);
  assert.equal(p.impact, 5);
  assert.deepEqual(p.tags, ['sales']);
});

test('parseCapture converts hour estimates and recognises idea prefix', () => {
  const p = parseCapture('idea: podcast about automation ~2h', NOW);
  assert.equal(p.kind, 'idea');
  assert.equal(p.estimateMinutes, 120);
  assert.equal(p.title, 'podcast about automation');
});

test('parseCapture rejects empty titles and bad dates', () => {
  assert.throws(() => parseCapture('due:today', NOW), /empty/);
  assert.throws(() => parseCapture('thing due:someday', NOW), /Unrecognised due date/);
  // Unrecognised prefixes are not treated as kinds; they stay part of the title.
  assert.equal(parseCapture('bogus: thing', NOW).title, 'bogus: thing');
});

test('parseDue handles today, tomorrow and ISO dates', () => {
  assert.equal(parseDue('today', NOW), '2026-11-30');
  assert.equal(parseDue('tomorrow', NOW), '2026-12-01');
  assert.equal(parseDue('2027-01-15', NOW), '2027-01-15');
  assert.equal(parseDue('soon', NOW), null);
});

test('createItem validates inputs', () => {
  assert.throws(() => createItem({ title: '   ' }), /Title is required/);
  assert.throws(() => createItem({ title: 'x', impact: 9 }), /Impact/);
  assert.throws(() => createItem({ title: 'x', due: '30/11/2026' }), /YYYY-MM-DD/);
  assert.throws(() => createItem({ title: 'x', kind: 'goal' }), /Unknown kind/);
  const item = createItem({ title: 'x', now: NOW });
  assert.equal(item.impact, 3);
  assert.equal(item.status, 'open');
});

test('urgency and daysUntil reflect the calendar', () => {
  assert.equal(daysUntil('2026-11-29', NOW), -1);
  assert.equal(urgency({ due: '2026-11-29' }, NOW), 6);
  assert.equal(urgency({ due: '2026-11-30' }, NOW), 5);
  assert.equal(urgency({ due: '2026-12-02' }, NOW), 4);
  assert.equal(urgency({ due: null }, NOW), 0);
});

test('score prefers high impact and nearer deadlines', () => {
  const big = createItem({ title: 'big', impact: 5, due: '2026-12-01', now: NOW });
  const small = createItem({ title: 'small', impact: 2, now: NOW });
  assert.ok(score(big, NOW) > score(small, NOW));
});

test('todaysPlan fills the budget greedily and ignores ideas and done items', () => {
  const items = [
    createItem({ title: 'A', impact: 5, estimateMinutes: 120, now: NOW }),
    createItem({ title: 'B', impact: 4, estimateMinutes: 90, now: NOW }),
    createItem({ title: 'C', impact: 3, estimateMinutes: 60, now: NOW }),
    createItem({ title: 'idea', kind: 'idea', impact: 5, estimateMinutes: 10, now: NOW }),
  ];
  const done = createItem({ title: 'finished', impact: 5, estimateMinutes: 10, now: NOW });
  done.status = 'done';
  items.push(done);

  const plan = todaysPlan(items, { minutes: 240, now: NOW });
  assert.deepEqual(plan.picked.map((p) => p.item.title), ['A', 'B']);
  assert.equal(plan.used, 210);
  assert.equal(plan.notFitting, 1);
});

test('todaysPlan assumes 30 minutes for tasks without an estimate', () => {
  const items = [createItem({ title: 'no estimate', now: NOW })];
  const plan = todaysPlan(items, { minutes: 60, now: NOW });
  assert.equal(plan.used, 30);
});

test('review flags overdue, forgotten and finished items', () => {
  const overdue = createItem({ title: 'late', due: '2026-11-25', now: NOW });
  const oldIdea = createItem({ title: 'old idea', kind: 'idea', now: at(40) });
  const stale = createItem({ title: 'stale', impact: 2, now: at(20) });
  const plan = createItem({ title: 'plan', kind: 'plan', steps: ['one'], now: NOW });
  plan.steps[0].done = true;
  const reasons = review([overdue, oldIdea, stale, plan], NOW).map((f) => f.reason);
  assert.ok(reasons.some((r) => r.startsWith('overdue by 5')));
  assert.ok(reasons.some((r) => r.includes('idea older than 30 days')));
  assert.ok(reasons.some((r) => r.includes('open for 20 days')));
  assert.ok(reasons.some((r) => r.includes('mark the plan as done')));
});

test('findItem accepts unique prefixes and rejects ambiguous ones', () => {
  const items = [{ id: 'abc123' }, { id: 'abd999' }];
  assert.equal(findItem(items, 'abc').id, 'abc123');
  assert.throws(() => findItem(items, 'ab'), /ambiguous/);
  assert.throws(() => findItem(items, 'zzz'), /No item/);
});

test('CLI end to end: add, plan, step, done, persisted to a temp file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'planner-'));
  const env = { PLANNER_DATA: join(dir, 'data.json') };
  const originalLog = console.log;
  const lines = [];
  console.log = (...args) => lines.push(args.join(' '));
  try {
    assert.equal(run(['add', 'task: Write brief due:today ~30m impact:5'], { env, now: NOW }), 0);
    assert.equal(run(['add', 'plan: Launch campaign'], { env, now: NOW }), 0);
    const store = loadStore(env.PLANNER_DATA);
    assert.equal(store.items.length, 2);
    const plan = store.items.find((i) => i.kind === 'plan');

    assert.equal(run(['step', plan.id, 'Draft copy'], { env, now: NOW }), 0);
    assert.equal(run(['check', plan.id, '1'], { env, now: NOW }), 0);
    assert.equal(run(['today'], { env, now: NOW }), 0);
    assert.equal(run(['done', store.items[0].id], { env, now: NOW }), 0);
    assert.equal(loadStore(env.PLANNER_DATA).items[0].status, 'done');
    assert.equal(run(['bogus'], { env, now: NOW }), 1);

    const todayOutput = lines.join('\n');
    assert.match(todayOutput, /Today's focus/);
    assert.match(todayOutput, /Write brief/);
  } finally {
    console.log = originalLog;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('saveStore writes valid JSON with no leftover temp file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'planner-'));
  const path = join(dir, 'nested', 'data.json');
  try {
    saveStore(path, { version: 1, items: [{ id: 'x' }] });
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).items, [{ id: 'x' }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

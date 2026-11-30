#!/usr/bin/env node
// Personal planning agent: capture ideas, tasks and plans, then get a focused daily plan.
import { pathToFileURL } from 'node:url';
import { createItem } from '../src/model.mjs';
import { parseCapture } from '../src/capture.mjs';
import { DEFAULT_BUDGET_MINUTES, review, score, todaysPlan, daysUntil } from '../src/planner.mjs';
import { defaultDataPath, findItem, loadStore, saveStore } from '../src/store.mjs';

const HELP = `planning-agent: organise ideas, tasks and plans

Usage:
  plan add <text>              Capture an item. Inline syntax:
                                 idea: / plan: / task:   kind prefix
                                 #tag                    tag
                                 due:today|tomorrow|YYYY-MM-DD
                                 ~45m or ~2h             time estimate
                                 impact:1..5            importance (default 3)
  plan today [--minutes N]     Best tasks that fit into a time budget (default ${DEFAULT_BUDGET_MINUTES})
  plan list [kind] [--all]     List open items (or everything with --all)
  plan show <id>               Show one item with its steps
  plan done <id>               Mark an item done
  plan promote <id>            Turn an idea into a task
  plan step <id> <text>        Add a step to an item (useful for plans)
  plan check <id> <n>          Toggle step n (1-based)
  plan review                  Flag overdue, stale and forgotten items
  plan rm <id>                 Delete an item

Data file: $PLANNER_DATA, or ~/.planning-agent/data.json by default.
Ids can be given as any unique prefix.
`;

function parseFlags(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--all') flags.all = true;
    else if (a === '--minutes') flags.minutes = Number(argv[++i]);
    else if (a === '--kind') flags.kind = argv[++i];
    else positional.push(a);
  }
  return { positional, flags };
}

function fmtDue(item, now) {
  if (!item.due) return '-';
  const d = daysUntil(item.due, now);
  if (d < 0) return `${item.due} (overdue)`;
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  return item.due;
}

function fmtMinutes(m) {
  if (!m) return '-';
  return m >= 60 && m % 60 === 0 ? `${m / 60}h` : `${m}m`;
}

function row(item, now) {
  const tags = item.tags.length ? ` #${item.tags.join(' #')}` : '';
  return [
    item.id.padEnd(8),
    item.kind.padEnd(5),
    `impact ${item.impact}`.padEnd(10),
    fmtMinutes(item.estimateMinutes).padEnd(6),
    fmtDue(item, now).padEnd(16),
    item.title + tags,
  ].join('  ');
}

function printItems(items, now) {
  if (items.length === 0) {
    console.log('Nothing here yet. Try: plan add "task: write the proposal due:tomorrow ~60m impact:5"');
    return;
  }
  for (const item of items) console.log(row(item, now));
}

function commandAdd(positional, now, data, path) {
  const parsed = parseCapture(positional.join(' '), now);
  const item = createItem({
    title: parsed.title,
    kind: parsed.kind ?? 'task',
    due: parsed.due,
    estimateMinutes: parsed.estimateMinutes,
    impact: parsed.impact,
    tags: parsed.tags,
    now,
  });
  data.items.push(item);
  saveStore(path, data);
  console.log(`Captured ${item.kind} ${item.id}: ${item.title}`);
}

function commandToday(flags, now, data) {
  const minutes = flags.minutes ?? DEFAULT_BUDGET_MINUTES;
  if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('--minutes must be a positive number.');
  const plan = todaysPlan(data.items, { minutes, now });
  if (plan.picked.length === 0) {
    console.log('No open tasks to plan. Capture something, or review your ideas with "plan list idea".');
    return;
  }
  console.log(`Today's focus (${fmtMinutes(plan.used)} of ${fmtMinutes(minutes)}):\n`);
  plan.picked.forEach((p, idx) => {
    const est = p.item.estimateMinutes ? '' : ' (no estimate, assumed 30m)';
    console.log(`${idx + 1}. [${p.item.id}] ${p.item.title}  — ${fmtMinutes(p.cost)}, due ${fmtDue(p.item, now)}, score ${score(p.item, now)}${est}`);
  });
  if (plan.notFitting > 0) console.log(`\n${plan.notFitting} more task(s) did not fit. Raise --minutes or defer them.`);
}

function commandShow(positional, data, now) {
  const item = findItem(data.items, positional[0]);
  console.log(row(item, now));
  console.log(`created ${item.createdAt.slice(0, 10)}, status ${item.status}`);
  if (item.steps.length) {
    console.log('\nSteps:');
    item.steps.forEach((s, idx) => console.log(`  ${idx + 1}. [${s.done ? 'x' : ' '}] ${s.text}`));
  }
}

function commandReview(data, now) {
  const findings = review(data.items, now);
  if (findings.length === 0) {
    console.log('All clear. Nothing overdue or forgotten.');
    return;
  }
  for (const f of findings) console.log(`[${f.item.id}] ${f.item.title}: ${f.reason}`);
}

export function run(argv, { env = process.env, now = new Date() } = {}) {
  const [command = 'help', ...rest] = argv;
  const { positional, flags } = parseFlags(rest);
  const path = defaultDataPath(env);

  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(HELP);
    return 0;
  }

  const data = loadStore(path);
  const mutate = (fn) => {
    fn();
    saveStore(path, data);
  };

  switch (command) {
    case 'add':
      if (positional.length === 0) throw new Error('Usage: plan add <text>');
      commandAdd(positional, now, data, path);
      return 0;
    case 'today':
      commandToday(flags, now, data);
      return 0;
    case 'list': {
      const kind = positional[0];
      const items = data.items
        .filter((i) => (flags.all || i.status === 'open') && (!kind || i.kind === kind))
        .sort((a, b) => score(b, now) - score(a, now));
      printItems(items, now);
      return 0;
    }
    case 'show':
      commandShow(positional, data, now);
      return 0;
    case 'done':
      mutate(() => {
        const item = findItem(data.items, positional[0]);
        item.status = 'done';
        item.doneAt = now.toISOString();
        item.updatedAt = now.toISOString();
        console.log(`Done: ${item.title}`);
      });
      return 0;
    case 'promote':
      mutate(() => {
        const item = findItem(data.items, positional[0]);
        if (item.kind !== 'idea') throw new Error(`"${item.id}" is a ${item.kind}, not an idea.`);
        item.kind = 'task';
        item.updatedAt = now.toISOString();
        console.log(`Promoted to task: ${item.title}`);
      });
      return 0;
    case 'step': {
      const [id, ...text] = positional;
      mutate(() => {
        const item = findItem(data.items, id);
        const stepText = text.join(' ').trim();
        if (!stepText) throw new Error('Usage: plan step <id> <text>');
        item.steps.push({ text: stepText, done: false });
        item.updatedAt = now.toISOString();
        console.log(`Added step ${item.steps.length} to ${item.id}`);
      });
      return 0;
    }
    case 'check': {
      const [id, n] = positional;
      mutate(() => {
        const item = findItem(data.items, id);
        const idx = Number(n) - 1;
        if (!Number.isInteger(idx) || idx < 0 || idx >= item.steps.length) throw new Error(`No step ${n}.`);
        item.steps[idx].done = !item.steps[idx].done;
        item.updatedAt = now.toISOString();
        console.log(`Step ${n} ${item.steps[idx].done ? 'done' : 'reopened'}`);
      });
      return 0;
    }
    case 'review':
      commandReview(data, now);
      return 0;
    case 'rm':
      mutate(() => {
        const item = findItem(data.items, positional[0]);
        data.items = data.items.filter((i) => i.id !== item.id);
        console.log(`Deleted: ${item.title}`);
      });
      return 0;
    default:
      console.error(`Unknown command "${command}".\n`);
      console.log(HELP);
      return 1;
  }
}

// Run only when executed directly, not when imported by tests.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = run(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  }
}

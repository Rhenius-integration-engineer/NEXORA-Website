# Planning agent

A small, dependency-free command-line assistant for keeping ideas, tasks and plans in order. It captures quick notes, ranks what matters, fits the day's work into a time budget, and flags things that are slipping.

Requires Node.js 20 or newer. No install step is needed.

## Quick start

```sh
cd planning-agent
node bin/plan.mjs add "task: Send proposal to Acme due:tomorrow ~45m impact:5 #sales"
node bin/plan.mjs add "idea: podcast about automation #content"
node bin/plan.mjs add "plan: Launch newsletter"
node bin/plan.mjs today --minutes 180
```

## Capturing

Write naturally and use inline tokens:

| Token | Meaning |
| --- | --- |
| `task:` / `idea:` / `plan:` | Kind. Defaults to `task`. |
| `#tag` | Tag, for grouping. |
| `due:today`, `due:tomorrow`, `due:2026-12-05` | Due date. |
| `~45m`, `~2h` | Time estimate. |
| `impact:1` to `impact:5` | Importance. Defaults to 3. |

## Commands

| Command | What it does |
| --- | --- |
| `add <text>` | Capture an item. |
| `today [--minutes N]` | Picks the highest-scoring open tasks that fit the budget (default 240 minutes). Tasks without an estimate count as 30 minutes. |
| `list [kind] [--all]` | Lists open items by score, or everything with `--all`. |
| `show <id>` | Shows one item and its steps. |
| `step <id> <text>` / `check <id> <n>` | Adds a step to an item, or toggles it. Useful for plans. |
| `promote <id>` | Turns an idea into a task. |
| `done <id>` / `rm <id>` | Completes or deletes an item. |
| `review` | Flags overdue tasks, undated high-impact tasks, tasks open over 14 days, ideas older than 30 days, and plans whose steps are all done. |

Ids can be given as any unique prefix.

## How items are scored

`score = impact × 2 + urgency`, where urgency is 6 when overdue, 5 for today or tomorrow, 4 within three days, 3 within a week, 2 within two weeks, 1 later, and 0 with no due date. Ties go to the shorter task.

## Where data is stored

Data is a plain JSON file, `~/.planning-agent/data.json` by default. Set `PLANNER_DATA=/path/to/file.json` to use another location. Keep the file outside the repository if it holds personal notes.

## Development

```sh
npm test
```

The tests use Node's built-in test runner and a fixed clock, so date logic is deterministic.

## Layout

```
bin/plan.mjs        CLI entry point
src/model.mjs       item shape and validation
src/capture.mjs     inline-syntax parser
src/planner.mjs     scoring, daily plan and review (pure functions)
src/store.mjs       JSON storage and id lookup
test/               unit and end-to-end tests
```

## Possible next steps

- Use an LLM to turn free-form voice or email notes into structured items. The capture function is the seam to replace.
- Sync to a calendar so the daily plan becomes time blocks.
- Add a weekly review that summarises completed work.

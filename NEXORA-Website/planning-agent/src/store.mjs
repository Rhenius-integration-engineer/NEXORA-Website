// JSON file storage. Writes go to a temp file first so a crash cannot corrupt the data.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export function defaultDataPath(env = process.env) {
  return env.PLANNER_DATA || join(homedir(), '.planning-agent', 'data.json');
}

export function loadStore(path) {
  if (!existsSync(path)) return { version: 1, items: [] };
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(data.items)) throw new Error(`Corrupt data file: ${path}`);
  return data;
}

export function saveStore(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, path);
}

// Finds an item by full id or unique id prefix.
export function findItem(items, query) {
  const exact = items.find((i) => i.id === query);
  if (exact) return exact;
  const matches = items.filter((i) => i.id.startsWith(query));
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) throw new Error(`No item with id "${query}".`);
  throw new Error(`Id "${query}" is ambiguous: ${matches.map((m) => m.id).join(', ')}.`);
}

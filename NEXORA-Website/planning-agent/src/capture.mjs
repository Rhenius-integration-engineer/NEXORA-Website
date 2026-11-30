// Parses quick-capture text such as:
//   "idea: podcast about automation #content"
//   "Send proposal to Acme due:tomorrow ~45m impact:5 #sales"
import { KINDS } from './model.mjs';

export function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Accepts "today", "tomorrow" or YYYY-MM-DD. Returns null if unrecognised.
export function parseDue(value, now = new Date()) {
  const v = String(value).toLowerCase();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (v === 'today') return formatDate(base);
  if (v === 'tomorrow') {
    base.setDate(base.getDate() + 1);
    return formatDate(base);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return null;
}

export function parseCapture(input, now = new Date()) {
  let text = String(input ?? '').trim();
  const out = { title: '', kind: null, due: null, estimateMinutes: null, impact: null, tags: [] };

  const prefix = text.match(/^(task|idea|plan):\s*/i);
  if (prefix) {
    out.kind = prefix[1].toLowerCase();
    text = text.slice(prefix[0].length);
  }

  const titleWords = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (word.length > 1 && word.startsWith('#')) {
      out.tags.push(word.slice(1).toLowerCase());
    } else if (/^due:/i.test(word)) {
      const due = parseDue(word.slice(4), now);
      if (!due) throw new Error(`Unrecognised due date "${word}". Use due:today, due:tomorrow or due:YYYY-MM-DD.`);
      out.due = due;
    } else if (/^impact:\d+$/i.test(word)) {
      out.impact = Number(word.slice(7));
    } else if (/^~\d+(m|h)$/i.test(word)) {
      const n = Number(word.slice(1, -1));
      out.estimateMinutes = /h$/i.test(word) ? n * 60 : n;
    } else {
      titleWords.push(word);
    }
  }

  out.title = titleWords.join(' ');
  if (!out.title) throw new Error('Nothing to capture: the title is empty.');
  if (out.kind && !KINDS.includes(out.kind)) throw new Error(`Unknown kind "${out.kind}".`);
  return out;
}

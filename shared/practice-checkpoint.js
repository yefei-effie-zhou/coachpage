const steps = ['recall', 'spell', 'context', 'listen'];
const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const validSteps = list => Array.isArray(list) && list.length <= steps.length &&
  new Set(list).size === list.length && list.every(step => steps.includes(step));
const only = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => keys.includes(key));
const cardId = id => typeof id === 'string' && id.length > 0 && id.length <= 256;
export const validVersion = id => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id);

// Checkpoints reference cards by ID. Never store definitions, sentences or typed answers.
export function validCheckpoint(data) {
  if (data === null) return true;
  if (!only(data, ['id', 'kind', 'exercise', 'language', 'index', 'total', 'count', 'queue', 'missed', 'answer']) ||
      !validVersion(data.id) || !['due', 'fresh', 'free', 'retry', 'difficult'].includes(data.kind) ||
      !['daily', 'mixed', ...steps].includes(data.exercise) ||
      !['all', 'nl', 'en', 'ja'].includes(data.language) ||
      ![null, 'correct', 'incorrect', 'revealed'].includes(data.answer) ||
      !integer(data.count, 200) || !integer(data.total, data.count * 4) || !integer(data.index, data.total - 1) ||
      !Array.isArray(data.queue) || !data.queue.length || !Array.isArray(data.missed) ||
      data.queue.length + data.missed.length > data.count) return false;
  const seen = new Set();
  let remaining = 0;
  for (const item of data.queue) {
    if (!only(item, ['id', 'steps', 'failedSteps', 'wrong', 'reviewed']) ||
        !cardId(item.id) || seen.has(item.id) || !validSteps(item.steps) || !item.steps.length ||
        !validSteps(item.failedSteps) || !integer(item.wrong, 1000) ||
        !(item.reviewed === null || (typeof item.reviewed === 'string' && Number.isFinite(Date.parse(item.reviewed))))) return false;
    seen.add(item.id);
    remaining += item.steps.length;
  }
  for (const item of data.missed) {
    if (!only(item, ['id', 'steps']) || !cardId(item.id) || seen.has(item.id) || !validSteps(item.steps)) return false;
    seen.add(item.id);
  }
  return remaining + data.index === data.total;
}

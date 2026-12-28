import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';

export const practiceDefaults = Object.freeze({
  reinforce: true, minutes: 10, firstDays: 1, secondDays: 3, retention: 90, fresh: 10, due: 25,
});
export const practiceRanges = {
  minutes: [1, 1439], firstDays: [1, 29], secondDays: [2, 30],
  retention: [75, 97], fresh: [1, 100], due: [1, 200],
};

export function practiceSettings(input) {
  const settings = { ...practiceDefaults };
  if (typeof input?.reinforce === 'boolean') settings.reinforce = input.reinforce;
  for (const [key, [min, max]] of Object.entries(practiceRanges)) {
    const value = input?.[key];
    if (Number.isInteger(value) && value >= min && value <= max) settings[key] = value;
  }
  if (settings.firstDays >= settings.secondDays) {
    settings.firstDays = practiceDefaults.firstDays;
    settings.secondDays = practiceDefaults.secondDays;
  }
  return settings;
}

const schedulers = new Map();
function schedulerFor(retention) {
  if (!schedulers.has(retention)) {
    schedulers.set(retention, fsrs({ request_retention: retention / 100, enable_fuzz: false, enable_short_term: true }));
  }
  return schedulers.get(retention);
}

export function practiceGrade(errors) {
  if (!Number.isSafeInteger(errors) || errors < 0) throw new RangeError('Invalid practice error count');
  if (!errors) return Rating.Easy;
  if (errors <= 3) return Rating.Good;
  if (errors <= 6) return Rating.Hard;
  return Rating.Again;
}

export function schedulePractice(item, errors, kind, now = new Date(), preferences) {
  const settings = practiceSettings(preferences);
  const previous = item.fsrs;
  const grade = practiceGrade(errors);
  const tracking = {
    last_review: now.toISOString(), errors,
    kind: previous?.last_review && new Date(previous.last_review).toDateString() === now.toDateString()
      ? previous.kind : kind,
  };
  // Keep fixed onboarding steps separate: FSRS can graduate Easy cards immediately
  // and treats intervals >= 1 day as long-term reviews.
  const step = previous?.warmup ?? (!previous && kind === 'fresh' ? 0 : null);
  if (settings.reinforce && step !== null && (errors || step < 3)) {
    const warmup = errors ? 1 : step + 1;
    const next = new Date(now);
    if (warmup === 1) next.setTime(now.getTime() + settings.minutes * 60000);
    else next.setDate(next.getDate() + (warmup === 2 ? settings.firstDays : settings.secondDays));
    return { next_review: next.toISOString(), fsrs: { ...tracking, warmup } };
  }
  // Older cards keep their existing due dates until the first actual FSRS review.
  // A fixed-interval level alone cannot recover memory stability or difficulty.
  const input = previous && !previous.warmup ? {
    ...previous, due: new Date(item.next_review), last_review: new Date(previous.last_review),
  } : createEmptyCard(now);
  const { due, ...memory } = schedulerFor(settings.retention).next(input, now, grade).card;
  return { next_review: due.toISOString(), fsrs: { ...memory, ...tracking } };
}

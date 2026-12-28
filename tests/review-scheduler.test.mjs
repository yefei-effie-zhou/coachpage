import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rating, State } from 'ts-fsrs';
import { practiceGrade, schedulePractice } from '../assets/review-scheduler.js';

test('TypeWords error boundaries and FSRS learning steps', () => {
  assert.deepEqual([0, 1, 3, 4, 6, 7, 9].map(practiceGrade),
    [Rating.Easy, Rating.Good, Rating.Good, Rating.Hard, Rating.Hard, Rating.Again, Rating.Again]);
  const now = new Date('2026-12-01T10:00:00Z');
  for (const [errors, minutes] of [[0, 8 * 1440], [1, 10], [4, 6], [7, 1]]) {
    const result = schedulePractice({ level: 2 }, errors, 'due', now);
    assert.equal(Date.parse(result.next_review) - now.getTime(), minutes * 60000);
    assert.equal(result.fsrs.reps, 1);
  }
});

test('serialized memory advances without resetting and records a lapse on a mature card', () => {
  const first = schedulePractice({}, 0, 'fresh', new Date('2026-12-01T10:00:00Z'), { reinforce: false });
  const next = schedulePractice(JSON.parse(JSON.stringify(first)), 7, 'due', new Date(first.next_review));
  assert.equal(next.fsrs.reps, 2);
  assert.equal(next.fsrs.lapses, 1);
  assert.equal(next.fsrs.state, State.Relearning);
  assert.equal(next.fsrs.kind, 'due');
  assert.equal(Date.parse(next.next_review) - Date.parse(first.next_review), 600000);
});

test('fresh cards move through 10 minutes, 1 day and 3 days before FSRS', () => {
  const first = schedulePractice({}, 0, 'fresh', new Date('2026-12-01T10:00:00Z'));
  assert.equal(first.next_review, '2026-12-01T10:10:00.000Z');
  const second = schedulePractice(first, 0, 'due', new Date(first.next_review));
  assert.equal(second.next_review, '2026-12-02T10:10:00.000Z');
  const third = schedulePractice(second, 0, 'due', new Date(second.next_review));
  assert.equal(third.next_review, '2026-12-05T10:10:00.000Z');
  const graduated = schedulePractice(third, 0, 'due', new Date(third.next_review));
  assert.equal(graduated.fsrs.reps, 1);
  assert.equal(graduated.fsrs.warmup, undefined);
  const restart = schedulePractice(third, 1, 'due', new Date(third.next_review), { minutes: 5 });
  assert.equal(restart.next_review, '2026-12-05T10:15:00.000Z');
  assert.equal(restart.fsrs.warmup, 1);
  const higher = schedulePractice(third, 0, 'due', new Date(third.next_review), { retention: 95 });
  assert.ok(higher.next_review < graduated.next_review);
});

import { expect, it } from 'vitest';
import { dailyExitCode, summarizeBatch } from './daily_gemini_tts_upgrade.mjs';

it('shows only completed uploads as upgrades and lists deferred and failed works separately', () => {
  const report = [
    { title: '睡蓮', status: 'ok' },
    { title: 'ゲルニカ', status: 'error', error: 'Upload failed' },
    { title: '夜のカフェテラス', status: 'error', deferred: true },
  ];
  expect(summarizeBatch(['睡蓮', 'ゲルニカ', '夜のカフェテラス', '手紙を書く女'], { report }))
    .toEqual([
      '- Upgraded: **1** — 睡蓮',
      '- Unprocessed: **2** — 夜のカフェテラス, 手紙を書く女',
      '- Errors: **1**',
      '  - ゲルニカ: Upload failed',
    ]);
});

it('fails a live run with zero completed and allows a successful dry run', () => {
  expect(dailyExitCode({ completed: 0, failed: false, dryRun: false })).toBe(1);
  expect(dailyExitCode({ completed: 1, failed: false, dryRun: false })).toBe(0);
  expect(dailyExitCode({ completed: 0, failed: false, dryRun: false, allCaughtUp: true })).toBe(0);
  expect(dailyExitCode({ completed: 0, failed: false, dryRun: true })).toBe(0);
  expect(dailyExitCode({ completed: 1, failed: true, dryRun: false })).toBe(1);
});

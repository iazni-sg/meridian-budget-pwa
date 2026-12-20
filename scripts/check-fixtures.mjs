#!/usr/bin/env node
import { execFileSync } from 'node:child_process';

execFileSync(process.execPath, ['scripts/generate-starter-sheet.mjs'], {
  stdio: 'inherit',
});

try {
  execFileSync('git', ['diff', '--exit-code', 'fixtures/starter-workbook/'], {
    stdio: 'inherit',
  });
} catch {
  console.error(
    'fixtures/starter-workbook/ is out of date. Run `npm run fixtures:starter` and commit the updated fixtures.',
  );
  process.exit(1);
}

const untracked = execFileSync(
  'git',
  ['ls-files', '--others', '--exclude-standard', 'fixtures/starter-workbook/'],
  { encoding: 'utf8' },
).trim();

if (untracked) {
  console.error(`Untracked files found in fixtures/starter-workbook/:\n${untracked}`);
  process.exit(1);
}

console.log('FIXTURES_CLEAN (fixtures/starter-workbook/ matches generator output)');

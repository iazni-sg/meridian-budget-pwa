import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const STEPS = [
  { name: 'typecheck', cmd: 'npm', args: ['run', 'typecheck'] },
  { name: 'lint', cmd: 'npm', args: ['run', 'lint'] },
  { name: 'test', cmd: 'npx', args: ['vitest', 'run', '--reporter=dot'] },
  { name: 'build', cmd: 'npm', args: ['run', 'build'] },
  { name: 'check:pii', cmd: 'npm', args: ['run', 'check:pii'] },
  { name: 'check:pii:test', cmd: 'npm', args: ['run', 'check:pii:test'] },
  { name: 'security:check', cmd: 'npm', args: ['run', 'security:check', '--', '--strict'] },
  { name: 'fixtures:check', cmd: 'npm', args: ['run', 'fixtures:check'] },
];

function formatDuration(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
}

function summarizeTestLine(output) {
  const ansiPattern = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.replace(ansiPattern, '').trim())
    .filter(Boolean);
  const filesLine = lines.find((line) => line.startsWith('Test Files'));
  const testsLine = lines.find((line) => line.startsWith('Tests '));
  if (filesLine || testsLine) {
    return [filesLine, testsLine].filter(Boolean).join(' | ');
  }
  return '';
}

const totalStart = performance.now();

for (const step of STEPS) {
  const start = performance.now();
  const result = spawnSync(step.cmd, step.args, {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  });
  const duration = formatDuration(performance.now() - start);
  const combined = `${result.stdout ?? ''}${result.stderr ?? ''}`;

  if (result.status !== 0) {
    console.error(`FAIL ${step.name} (${duration})`);
    if (result.error) {
      console.error(result.error.message);
    }
    process.stderr.write(combined);
    process.exit(result.status ?? 1);
  }

  const extra = step.name === 'test' ? summarizeTestLine(combined) : '';
  console.log(`PASS ${step.name} (${duration})${extra ? ` — ${extra}` : ''}`);
}

console.log(`ALL PASS (${formatDuration(performance.now() - totalStart)})`);

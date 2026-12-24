#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const scannerPath = join(here, 'check-pii.mjs');
const repoRoot = join(here, '..');
const SLASH = '/';
const BACKSLASH = '\\';
const DOUBLE_BACKSLASH = '\\\\';
const USERS_WORD = ['Us', 'ers'].join('');
const LOWER_USERS_WORD = ['us', 'ers'].join('');
const UPPER_USERS_WORD = ['US', 'ERS'].join('');
const MIXED_USERS_WORD = ['Us', 'ErS'].join('');
const HOME_WORD = ['ho', 'me'].join('');
const PLACEHOLDER = ['<', 'na', 'me', '>'].join('');
const SYNTHETIC_USER = ['syn', 'thetic', 'user'].join('');
const SECOND_USER = ['syn', 'thetic', 'second'].join('');

const posixUsersPath = (user) => [SLASH, USERS_WORD, SLASH, user, '/proj/file.txt'].join('');
const linuxHomePath = (user, tail = '') => [SLASH, HOME_WORD, SLASH, user, tail].join('');
const windowsBackslashPath = (drive, user, word = USERS_WORD) =>
  [drive, ':', BACKSLASH, word, BACKSLASH, user, BACKSLASH, 'proj', BACKSLASH, 'file.txt'].join('');
const windowsEscapedBackslashPath = (drive, user, word = USERS_WORD) =>
  [drive, ':', DOUBLE_BACKSLASH, word, DOUBLE_BACKSLASH, user, DOUBLE_BACKSLASH, 'proj'].join('');
const windowsForwardPath = (drive, user, word = USERS_WORD) =>
  [drive, ':', SLASH, word, SLASH, user, '/proj/file.txt'].join('');
const windowsSegmentPath = (drive, user, word = USERS_WORD) =>
  [drive, ':', BACKSLASH, word, BACKSLASH, user].join('');

function runScanner(cwd) {
  try {
    execFileSync(process.execPath, [scannerPath], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return 0;
  } catch (error) {
    return typeof error.status === 'number' ? error.status : 1;
  }
}

function runSample(content) {
  const dir = mkdtempSync(join(tmpdir(), 'check-pii-case-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const text = content.endsWith('\n') ? content : `${content}\n`;
    writeFileSync(join(dir, 'sample.txt'), text, 'utf8');
    return runScanner(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const cases = [
  {
    name: 'detects synthetic macOS user-home path',
    expectFailure: true,
    samples: [`log located at ${posixUsersPath(SYNTHETIC_USER)} today`],
  },
  {
    name: 'detects synthetic Windows backslash user-home path',
    expectFailure: true,
    samples: [
      `log located at ${windowsBackslashPath('D', SYNTHETIC_USER)} today`,
      `log located at ${windowsEscapedBackslashPath('E', SECOND_USER)} today`,
    ],
  },
  {
    name: 'detects synthetic Windows forward-slash user-home path',
    expectFailure: true,
    samples: [`log located at ${windowsForwardPath('F', SYNTHETIC_USER)} today`],
  },
  {
    name: 'detects synthetic Linux user-home path',
    expectFailure: true,
    samples: [`log located at ${linuxHomePath(SYNTHETIC_USER, '/proj/file.txt')} today`],
  },
  {
    name: 'detects synthetic Linux user-home path at end of line',
    expectFailure: true,
    samples: [`trailing reference ${linuxHomePath(SYNTHETIC_USER)}`],
  },
  {
    name: 'allows generic placeholder user-home paths',
    expectFailure: false,
    samples: [
      `example ${posixUsersPath(PLACEHOLDER)} shown`,
      `example ${windowsBackslashPath('C', PLACEHOLDER)} shown`,
      `example ${linuxHomePath(PLACEHOLDER, '/proj/file.txt')} shown`,
    ],
  },
  {
    name: 'does not allow bare generic username words',
    expectFailure: true,
    samples: [
      `log located at ${posixUsersPath('user')} today`,
      `log located at ${windowsForwardPath('C', 'user')} today`,
      `log located at ${linuxHomePath('user', '/proj/file.txt')} today`,
    ],
  },
  {
    name: 'passes clean system, relative, URL and shorthand paths',
    expectFailure: false,
    samples: [
      'system tool at /usr/local/bin/node runs',
      'system tool at /opt/homebrew/bin/tool runs',
      ['relative path src', SLASH, USERS_WORD, '/shared/component.ts stays'].join(''),
      ['relative path docs', SLASH, HOME_WORD, '/guide.md stays'].join(''),
      ['see https://example.com', SLASH, USERS_WORD, '/someone/page online'].join(''),
      ['see https://example.net', SLASH, HOME_WORD, '/someone page online'].join(''),
      'shorthand ~/proj/file.txt stays',
      'shorthand ~synthetic/proj stays',
      `prefix only ${[SLASH, USERS_WORD, SLASH].join('')} ends`,
      `prefix only ${[SLASH, HOME_WORD, SLASH].join('')} ends`,
    ],
  },
  {
    name: 'passes on this repository (no self-match)',
    expectFailure: false,
    repo: true,
    samples: [],
  },
  {
    name: 'detects synthetic Windows user-home path in any letter case',
    expectFailure: true,
    samples: [
      `log located at ${windowsBackslashPath('C', SYNTHETIC_USER, LOWER_USERS_WORD)} today`,
      `log located at ${windowsForwardPath('D', SYNTHETIC_USER, UPPER_USERS_WORD)} today`,
      `log located at ${windowsEscapedBackslashPath('E', SECOND_USER, LOWER_USERS_WORD)} today`,
      `log located at ${windowsBackslashPath('F', SYNTHETIC_USER, MIXED_USERS_WORD)} today`,
    ],
  },
  {
    name: 'allows allowed segments before sentence-ending punctuation',
    expectFailure: false,
    samples: [
      `The placeholder is ${[SLASH, USERS_WORD, SLASH, PLACEHOLDER].join('')}.`,
      `The tooling home is ${linuxHomePath(['anti', 'gravity'].join(''))}.`,
      `The placeholder is ${windowsSegmentPath('C', PLACEHOLDER)}.`,
    ],
  },
  {
    name: 'still detects bare generic username before sentence-ending punctuation',
    expectFailure: true,
    samples: [
      `The location is ${[SLASH, USERS_WORD, SLASH, 'user'].join('')}.`,
      `The location is ${windowsSegmentPath('C', 'user')}.`,
      `The location is ${linuxHomePath('user')}.`,
      `log located at ${linuxHomePath(['synthetic', '.', 'user'].join(''), '/proj/file.txt')} today`,
    ],
  },
];

let passed = 0;
const failedNames = [];

for (const testCase of cases) {
  let ok = true;
  if (testCase.repo) {
    const status = runScanner(repoRoot);
    ok = testCase.expectFailure ? status !== 0 : status === 0;
  } else {
    for (const sample of testCase.samples) {
      const status = runSample(sample);
      const sampleOk = testCase.expectFailure ? status !== 0 : status === 0;
      if (!sampleOk) ok = false;
    }
  }
  if (ok) {
    passed += 1;
    console.log(`PASS ${testCase.name}`);
  } else {
    failedNames.push(testCase.name);
    console.log(`FAIL ${testCase.name}`);
  }
}

console.log(`${passed}/${cases.length} cases passed`);
if (failedNames.length > 0) {
  console.log(`failed cases: ${failedNames.join('; ')}`);
  process.exit(1);
}

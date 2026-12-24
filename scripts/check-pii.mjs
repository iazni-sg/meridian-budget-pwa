#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const SELF_REL = 'scripts/check-pii.mjs';
const SKIP_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svg',
  '.xlsx', '.pdf', '.woff', '.woff2', '.ttf', '.eot', '.zip', '.map',
]);

const SYNTHETIC_IBKR_ALLOWLIST = new Set([
  'U1234567',
  'U0000000',
  'U9999999',
  'U7654321',
  'U1111111',
]);

const SAFE_EMAIL_DOMAINS = [
  'example.com',
  'example.org',
  'example.net',
  'users.noreply.github.com',
  'meridian.local',
  'meridian.test',
  'invalid',
];

const SAFE_SHEET_ID_PREFIXES = [
  'mock',
  'your',
  'example',
  'synthetic',
  'placeholder',
  'demo',
  '1abc',
  'sheet_id',
  'spreadsheet_id',
];

const SAFE_HOME_USER_SEGMENTS = new Set(['<name>', 'antigravity']);

const RULES = [
  {
    name: 'Potential IBKR account ID',
    regex: /\bU[0-9]{7}\b/g,
    isAllowed: (match) => SYNTHETIC_IBKR_ALLOWLIST.has(match),
  },
  {
    name: 'Potential 16-digit card number',
    regex: /\b[0-9]{4}[- ][0-9]{4}[- ][0-9]{4}[- ][0-9]{4}\b/g,
    isAllowed: (match) => {
      const digits = match.replace(/[- ]/g, '');
      return /^(?:0{16}|1{16}|4111111111111111|4242424242424242|1234567890123456|000000000000[0-9]{4})$/.test(digits);
    },
  },
  {
    name: 'Google Sheet URL with real-looking ID',
    regex: /docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{15,})/g,
    isAllowed: (_match, group1) => {
      if (group1 === '1CleanClonedSpreadsheetId1234567') return true;
      const lower = (group1 || '').toLowerCase();
      return SAFE_SHEET_ID_PREFIXES.some((prefix) => lower.startsWith(prefix) || lower.includes('mock') || lower.includes('example') || lower.includes('your_'));
    },
  },
  {
    name: 'Private Notion workspace link',
    regex: /https?:\/\/(?:app\.notion\.com|www\.notion\.so|notion\.so)\/[A-Za-z0-9/_-]+/g,
    isAllowed: () => false,
  },
  {
    name: 'Potential API key or OAuth token',
    regex: /\b(?:AIza[0-9A-Za-z_-]{35}|GOCSPX-[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z._-]{20,}|ghp_[0-9A-Za-z]{30,}|github_pat_[0-9A-Za-z_]{30,})\b/g,
    isAllowed: () => false,
  },
  {
    name: 'Non-example email address',
    regex: /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
    isAllowed: (match, domain) => {
      const lowerMatch = match.toLowerCase();
      const lowerDomain = (domain || '').toLowerCase();
      if (lowerMatch === 'user@drive.google.com') return true;
      if (lowerMatch.endsWith('@types/node')) return true;
      if (lowerDomain === 'sentry.io' || lowerDomain === 'npmjs.org') return true;
      return SAFE_EMAIL_DOMAINS.some((safe) => lowerDomain === safe || lowerDomain.endsWith(`.${safe}`));
    },
  },
  {
    name: 'Local user home path',
    regex: /(?:(?<![\w./:-])\/(?:Users|home)\/|(?<![A-Za-z0-9])[A-Za-z]:(?:\\\\|\\|\/)(?:[Uu][Ss][Ee][Rr][Ss])(?:\\\\|\\|\/))([A-Za-z0-9_<>-]+(?:\.[A-Za-z0-9_<>-]+)*)/g,
    isAllowed: (_match, group1) => SAFE_HOME_USER_SEGMENTS.has(group1),
  },
];

function listTrackedAndStagedFiles() {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((rel) => rel !== SELF_REL)
    .filter((rel) => !rel.startsWith('node_modules/') && !rel.startsWith('dist/'))
    .filter((rel) => !SKIP_EXTENSIONS.has(path.extname(rel).toLowerCase()));
}

const files = listTrackedAndStagedFiles();
const findings = [];

for (const rel of files) {
  let content;
  try {
    content = readFileSync(rel, 'utf8');
  } catch {
    continue;
  }
  if (content.includes('\u0000')) continue;

  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (const rule of RULES) {
      rule.regex.lastIndex = 0;
      let m;
      while ((m = rule.regex.exec(line)) !== null) {
        if (!rule.isAllowed(m[0], m[1])) {
          findings.push({
            file: rel,
            line: i + 1,
            rule: rule.name,
            sample: m[0].slice(0, 64),
          });
        }
      }
    }
  }
}

if (findings.length > 0) {
  console.error(`PII / hygiene audit FAILED (${findings.length} finding(s)):`);
  for (const f of findings) {
    console.error(`  - ${f.file}:${f.line} [${f.rule}] ${f.sample}`);
  }
  process.exit(1);
}

console.log(`PII_CLEAN (${files.length} text files scanned)`);

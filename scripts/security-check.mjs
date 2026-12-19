#!/usr/bin/env node
/**
 * Multi-Ecosystem Automated Security Sentinel
 * Checks npm/Composer/Go/Python/Rust packages (npm audit + OSV.dev),
 * CISA Known Exploited Vulnerabilities (KEV) with patched-version triage,
 * Node.js runtime security release lines, 2026 Post-Quantum Cryptography (PQC)
 * & CBOM posture, GitHub Actions SHA pinning, web CSP/HSTS headers, and secret leaks.
 *
 * Zero external dependencies — works on Node 20/22/24+.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.next',
  'coverage',
  'vendor',
  '.agents',
  '__pycache__',
]);

const TEXT_EXTS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.php',
  '.py',
  '.go',
  '.rs',
  '.cs',
  '.java',
  '.rb',
  '.html',
  '.json',
  '.yml',
  '.yaml',
  '.toml',
]);

// Known critical KEV semver fixes (supplementing OSV/NVD when a newly published KEV hasn't propagated yet)
const KNOWN_KEV_FIXES = {
  'CVE-2026-140097': {
    package: 'vite',
    ecosystem: 'npm',
    isFixed: (v) =>
      semverInBranches(v, [
        [6, 4, 6],
        [7, 3, 8],
        [8, 1, 7],
        [8, 2, 5],
        [8, 3, 7],
      ]) || parseSemver(v).major >= 9,
    note: 'Fixed in Vite >=6.4.6 / >=7.3.8 / >=8.1.7 / >=8.2.5 / >=8.3.7 and 8.4.x; only exposed dev servers (--host) are reachable.',
  },
};

function parseSemver(raw) {
  const clean = String(raw || '').replace(/^[^0-9]*/, '').split(/[-+]/)[0];
  const [maj = 0, min = 0, pat = 0] = clean.split('.').map((n) => Number(n) || 0);
  return { major: maj, minor: min, patch: pat };
}

function semverInBranches(version, floors) {
  const v = parseSemver(version);
  for (const [maj, min, pat] of floors) {
    if (v.major === maj && v.minor === min && v.patch >= pat) return true;
    if (v.major === maj && v.minor > min) return true;
  }
  return false;
}

function parseArgs(argv) {
  const opts = {
    root: process.cwd(),
    markdown: null,
    json: null,
    offline: false,
    strict: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root' && argv[i + 1]) {
      opts.root = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--markdown' && argv[i + 1]) {
      opts.markdown = argv[i + 1];
      i += 1;
    } else if (arg === '--json' && argv[i + 1]) {
      opts.json = argv[i + 1];
      i += 1;
    } else if (arg === '--offline') {
      opts.offline = true;
    } else if (arg === '--strict') {
      opts.strict = true;
    }
  }
  return opts;
}

function readTextSafe(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function readJsonSafe(filePath) {
  const raw = readTextSafe(filePath);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function walkFiles(dir, files = []) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const ent of entries) {
    if (SKIP_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkFiles(full, files);
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if (TEXT_EXTS.has(ext) || ent.name.endsWith('.lock')) {
        files.push(full);
      }
    }
  }
  return files;
}

async function fetchJsonWithTimeout(url, init = {}, timeoutMs = 10_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'security-sentinel/1.0',
        Accept: 'application/json',
        ...(init.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function detectEcosystems(root, allFiles) {
  const ecosystems = new Set();
  if (fs.existsSync(path.join(root, 'package.json'))) ecosystems.add('npm');
  if (
    fs.existsSync(path.join(root, 'composer.json')) ||
    allFiles.some((f) => f.endsWith('.php'))
  ) {
    ecosystems.add('php');
  }
  if (
    fs.existsSync(path.join(root, 'requirements.txt')) ||
    fs.existsSync(path.join(root, 'pyproject.toml')) ||
    fs.existsSync(path.join(root, 'poetry.lock'))
  ) {
    ecosystems.add('python');
  }
  if (fs.existsSync(path.join(root, 'go.mod'))) ecosystems.add('go');
  if (fs.existsSync(path.join(root, 'Cargo.toml'))) ecosystems.add('rust');
  if (allFiles.some((f) => f.endsWith('.csproj'))) ecosystems.add('dotnet');
  if (fs.existsSync(path.join(root, 'index.html'))) ecosystems.add('web-pwa');
  return Array.from(ecosystems);
}

function collectLockfilePackages(root) {
  const pkgs = [];
  const seen = new Set();
  const byName = new Map();

  const pushPkg = (ecosystem, name, version) => {
    if (!name || !version) return;
    const cleanVer = String(version).replace(/^[^0-9]*/, '').trim();
    if (!cleanVer || cleanVer.includes('*')) return;
    const key = `${ecosystem}:${name}@${cleanVer}`;
    if (seen.has(key)) return;
    seen.add(key);
    pkgs.push({ ecosystem, name, version: cleanVer });
    byName.set(`${ecosystem}:${name.toLowerCase()}`, cleanVer);
  };

  const npmLock = readJsonSafe(path.join(root, 'package-lock.json'));
  if (npmLock && npmLock.packages && typeof npmLock.packages === 'object') {
    for (const [pkgPath, meta] of Object.entries(npmLock.packages)) {
      if (!pkgPath || !meta || typeof meta !== 'object') continue;
      const match = /node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(pkgPath);
      const name = meta.name || (match ? match[1] : '');
      if (name && meta.version) {
        pushPkg('npm', name, meta.version);
      }
    }
  }

  const composerLock = readJsonSafe(path.join(root, 'composer.lock'));
  if (composerLock) {
    for (const listKey of ['packages', 'packages-dev']) {
      if (Array.isArray(composerLock[listKey])) {
        for (const pkg of composerLock[listKey]) {
          if (pkg?.name && pkg?.version) {
            pushPkg('Packagist', pkg.name, String(pkg.version).replace(/^v/, ''));
          }
        }
      }
    }
  }

  const reqTxt = readTextSafe(path.join(root, 'requirements.txt'));
  if (reqTxt) {
    for (const line of reqTxt.split('\n')) {
      const m = /^([A-Za-z0-9._-]+)==([A-Za-z0-9.+_-]+)/.exec(line.trim());
      if (m) pushPkg('PyPI', m[1], m[2]);
    }
  }

  const goMod = readTextSafe(path.join(root, 'go.mod'));
  if (goMod) {
    for (const line of goMod.split('\n')) {
      const m = /^\s*([^\s]+)\s+v([0-9]+\.[0-9]+\.[0-9]+[^\s]*)/.exec(line);
      if (m && !m[1].startsWith('//') && m[1] !== 'go') {
        pushPkg('Go', m[1], `v${m[2]}`);
      }
    }
  }

  return { packages: pkgs, byName };
}

function runNpmAudit(root) {
  if (!fs.existsSync(path.join(root, 'package-lock.json'))) {
    return null;
  }
  const proc = spawnSync('npm', ['audit', '--json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 15 * 1024 * 1024,
  });
  const output = (proc.stdout || '').trim();
  if (!output) return null;
  try {
    const report = JSON.parse(output);
    const meta = report?.metadata?.vulnerabilities || {};
    const vulns = report?.vulnerabilities || {};
    const details = Object.values(vulns).map((v) => ({
      name: v.name,
      severity: v.severity,
      isDirect: Boolean(v.isDirect),
      fixAvailable: Boolean(v.fixAvailable),
    }));
    return {
      total: Number(meta.total || details.length || 0),
      critical: Number(meta.critical || 0),
      high: Number(meta.high || 0),
      moderate: Number(meta.moderate || 0),
      low: Number(meta.low || 0),
      details,
    };
  } catch {
    return null;
  }
}

async function queryOsvBatch(packages) {
  if (packages.length === 0) return { scanned: 0, findings: [], osvVulnIds: new Set(), errors: [] };
  const findings = [];
  const osvVulnIds = new Set();
  const errors = [];
  const batchSize = 150;

  for (let i = 0; i < packages.length; i += batchSize) {
    const slice = packages.slice(i, i + batchSize);
    const body = {
      queries: slice.map((p) => ({
        version: p.version,
        package: { name: p.name, ecosystem: p.ecosystem },
      })),
    };
    try {
      const resp = await fetchJsonWithTimeout(
        'https://api.osv.dev/v1/querybatch',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        12_000,
      );
      const results = Array.isArray(resp?.results) ? resp.results : [];
      results.forEach((r, idx) => {
        if (Array.isArray(r?.vulns) && r.vulns.length > 0) {
          const pkg = slice[idx];
          for (const v of r.vulns) {
            osvVulnIds.add(v.id);
            findings.push({
              ecosystem: pkg.ecosystem,
              package: `${pkg.name}@${pkg.version}`,
              id: v.id,
              modified: v.modified || '',
            });
          }
        }
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { scanned: packages.length, findings, osvVulnIds, errors };
}

async function checkNodeReleases(root) {
  const relList = await fetchJsonWithTimeout(
    'https://nodejs.org/dist/index.json',
    {},
    10_000,
  );
  if (!Array.isArray(relList)) return null;

  const latestByMajor = new Map();
  for (const row of relList) {
    const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(String(row.version || ''));
    if (!m) continue;
    const major = Number(m[1]);
    if (major < 20) continue;
    if (!latestByMajor.has(major)) {
      latestByMajor.set(major, {
        version: row.version,
        security: Boolean(row.security),
        lts: row.lts || false,
        date: row.date,
      });
    }
  }

  const wfMajors = new Set();
  const wfDir = path.join(root, '.github', 'workflows');
  if (fs.existsSync(wfDir)) {
    for (const wf of fs.readdirSync(wfDir)) {
      if (!wf.endsWith('.yml') && !wf.endsWith('.yaml')) continue;
      const raw = readTextSafe(path.join(wfDir, wf)) || '';
      for (const m of raw.matchAll(/node-version:\s*['"]?(\d+)/g)) {
        wfMajors.add(Number(m[1]));
      }
    }
  }

  const currentMajor = Number(process.version.replace(/^v/, '').split('.')[0]);
  return {
    currentNode: process.version,
    currentLineLatest: latestByMajor.get(currentMajor) || null,
    lts22Latest: latestByMajor.get(22) || null,
    lts24Latest: latestByMajor.get(24) || null,
    workflowMajors: Array.from(wfMajors),
  };
}

async function checkCisaKev(root, ecosystems, pkgMap, osvVulnIds) {
  const data = await fetchJsonWithTimeout(
    'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json',
    {},
    12_000,
  );
  const vulns = Array.isArray(data?.vulnerabilities) ? data.vulnerabilities : [];
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 90);
  const cutoffIso = cutoff.toISOString().slice(0, 10);

  const recent = vulns.filter((v) => String(v.dateAdded || '') >= cutoffIso);
  const ecoSet = new Set(ecosystems);
  const pkgJson = readJsonSafe(path.join(root, 'package.json'));
  const devCmd = String(pkgJson?.scripts?.dev || '');

  const relevant = [];
  const mitigated = [];
  const globalNotable = [];

  for (const v of recent) {
    const headerText =
      `${v.vendorProject || ''} ${v.product || ''} ${v.vulnerabilityName || ''}`.toLowerCase();
    const text = `${headerText} ${v.shortDescription || ''}`.toLowerCase();
    const isPhp = /\bphp\b|wordpress|laravel|symfony/.test(text);
    const isNpmEcosystem =
      /\bnpmjs\b|\bnode\s+package\s+manager\b|\bnpm\s+(?:cli|package|packages|registry|module|modules|ecosystem|script|scripts)\b/.test(
        text,
      ) ||
      (/\bnpm\b/.test(headerText) &&
        !/\(npm\)/i.test(`${v.product || ''} ${v.vulnerabilityName || ''}`));
    const isNodeNpm =
      /\bnode\.?js\b|\bvite\b|\breact\b|pdf\.?js/.test(text) || isNpmEcosystem;
    const isPython = /\bpython\b|django|flask|pypi\b/.test(text);
    const isGo = /\bgolang\b|\bgo\s/.test(text);
    const isDotnet = /\.net\b|asp\.net|\biis\b/.test(text);
    const isGithub =
      /\bgithub\s+actions\b|\bnx\s+console\b|\bgithub\s+(cli|enterprise|server)\b/.test(
        text,
      );

    const hit =
      (isPhp && ecoSet.has('php')) ||
      (isNodeNpm && ecoSet.has('npm')) ||
      (isPython && ecoSet.has('python')) ||
      (isGo && ecoSet.has('go')) ||
      (isDotnet && ecoSet.has('dotnet')) ||
      isGithub;

    const entry = {
      cveID: v.cveID,
      vendor: v.vendorProject,
      product: v.product,
      dateAdded: v.dateAdded,
      name: v.vulnerabilityName,
      mitigationNote: '',
    };

    if (hit) {
      const knownFix = KNOWN_KEV_FIXES[v.cveID];
      if (knownFix && !osvVulnIds.has(v.cveID)) {
        const installed = pkgMap.get(`${knownFix.ecosystem}:${knownFix.package}`);
        if (installed && knownFix.isFixed(installed) && !/--host\b/.test(devCmd)) {
          entry.mitigationNote = `Patched (${knownFix.package}@${installed}; ${knownFix.note})`;
          mitigated.push(entry);
          continue;
        }
      }
      relevant.push(entry);
    } else if (isPhp || isDotnet || isNodeNpm || isPython || globalNotable.length < 6) {
      globalNotable.push(entry);
    }
  }

  return {
    catalogVersion: data?.catalogVersion || 'unknown',
    recentCount90d: recent.length,
    relevant,
    mitigated,
    globalNotable: globalNotable.slice(0, 8),
  };
}

function auditWorkflowsAndRuntimes(root) {
  const wfDir = path.join(root, '.github', 'workflows');
  const findings = [];
  const checkedWorkflows = [];

  if (!fs.existsSync(wfDir)) {
    return { checkedWorkflows, findings };
  }

  const wfFiles = fs
    .readdirSync(wfDir)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'));

  for (const wfName of wfFiles) {
    const full = path.join(wfDir, wfName);
    const content = readTextSafe(full) || '';
    checkedWorkflows.push(wfName);

    if (!/^permissions\s*:/m.test(content)) {
      findings.push({
        severity: 'HIGH',
        category: 'Supply Chain / CI',
        file: `.github/workflows/${wfName}`,
        message: 'Workflow is missing explicit top-level `permissions:` block (least privilege).',
      });
    } else if (/permissions\s*:\s*write-all/i.test(content)) {
      findings.push({
        severity: 'CRITICAL',
        category: 'Supply Chain / CI',
        file: `.github/workflows/${wfName}`,
        message: 'Workflow grants overly broad `permissions: write-all`.',
      });
    }

    const usesMatches = content.matchAll(/uses:\s*(['"]?)([^\s'"#]+)\1/g);
    for (const m of usesMatches) {
      const target = m[2];
      if (target.startsWith('./') || target.startsWith('docker://')) continue;
      const atIdx = target.lastIndexOf('@');
      const ref = atIdx >= 0 ? target.slice(atIdx + 1) : '';
      if (!/^[0-9a-f]{40}$/i.test(ref)) {
        findings.push({
          severity: 'HIGH',
          category: 'Supply Chain / Actions',
          file: `.github/workflows/${wfName}`,
          message: `Action "${target}" is not pinned to an immutable 40-char commit SHA (mitigates 2026 tag-redirect attacks).`,
        });
      }
    }

    const nodeMatches = content.matchAll(/node-version:\s*['"]?(\d+)/g);
    for (const m of nodeMatches) {
      const major = Number(m[1]);
      if (major > 0 && major <= 20) {
        findings.push({
          severity: 'HIGH',
          category: 'Runtime EOL',
          file: `.github/workflows/${wfName}`,
          message: `Node.js ${major} is EOL/deprecated on GitHub Actions; upgrade to Node 22 or 24 LTS.`,
        });
      }
    }
  }

  return { checkedWorkflows, findings };
}

function auditCryptoAndPqc(root, allFiles) {
  const findings = [];
  const cbom = new Set();

  for (const full of allFiles) {
    const rel = path.relative(root, full).replace(/\\/g, '/');
    if (
      rel.includes('__tests__') ||
      rel.endsWith('.test.ts') ||
      rel.endsWith('.test.tsx') ||
      rel.startsWith('e2e/') ||
      rel === 'scripts/security-check.mjs'
    ) {
      continue;
    }
    const content = readTextSafe(full);
    if (!content) continue;

    if (/AES-GCM|deriveKey\s*\(/.test(content)) {
      cbom.add('AES-256-GCM (Symmetric Web Crypto — Grover PQC safe >=128-bit)');
    }
    if (/PBKDF2/i.test(content)) {
      const iterMatch = /PBKDF2_ITERATIONS\s*=\s*([0-9_]+)/.exec(content);
      const iters = iterMatch ? Number(iterMatch[1].replace(/_/g, '')) : null;
      if (iters !== null) {
        cbom.add(`PBKDF2-HMAC-SHA256 (${iters.toLocaleString('en-US')} iterations)`);
        if (iters < 600_000) {
          findings.push({
            severity: 'MEDIUM',
            category: 'PQC / OWASP KDF',
            file: rel,
            message: `PBKDF2_ITERATIONS is ${iters} (< 600,000 recommended OWASP work factor).`,
          });
        }
      }
    }

    if (/createHash\(\s*['"]md5['"]\s*\)|createHash\(\s*['"]sha1['"]\s*\)/i.test(content)) {
      findings.push({
        severity: 'HIGH',
        category: 'Weak Cryptography',
        file: rel,
        message: 'Broken hash primitive (MD5/SHA-1) detected.',
      });
    }

    if (/\b(?:RSASSA-PKCS1-v1_5|RSA-OAEP|ECDSA|ECDH|createSign\(\s*['"]RSA)/i.test(content)) {
      cbom.add('Classical Asymmetric Crypto (RSA/ECDSA/ECDH — Shor PQC migration candidate)');
      findings.push({
        severity: 'MEDIUM',
        category: '2026 PQC Readiness',
        file: rel,
        message:
          'Classical RSA/ECC primitive detected; plan hybrid migration to NIST FIPS 203 (ML-KEM) / FIPS 204 (ML-DSA).',
      });
    }
  }

  return { cbom: Array.from(cbom), findings };
}

function auditWebHeadersAndSecrets(root, allFiles) {
  const findings = [];

  const indexHtml = readTextSafe(path.join(root, 'index.html'));
  if (indexHtml) {
    if (!/Content-Security-Policy/i.test(indexHtml)) {
      findings.push({
        severity: 'HIGH',
        category: 'Web Headers / CSP',
        file: 'index.html',
        message: 'Missing Content-Security-Policy meta tag.',
      });
    } else if (/unsafe-eval/i.test(indexHtml)) {
      findings.push({
        severity: 'HIGH',
        category: 'Web Headers / CSP',
        file: 'index.html',
        message: "CSP permits `'unsafe-eval'`.",
      });
    }
  }

  const vercelJson = readJsonSafe(path.join(root, 'vercel.json'));
  if (vercelJson) {
    const hdrs = JSON.stringify(vercelJson.headers || []).toLowerCase();
    for (const reqHdr of [
      'content-security-policy',
      'x-content-type-options',
      'x-frame-options',
      'strict-transport-security',
    ]) {
      if (!hdrs.includes(reqHdr)) {
        findings.push({
          severity: 'MEDIUM',
          category: 'Web Headers',
          file: 'vercel.json',
          message: `Missing recommended HTTP header "${reqHdr}".`,
        });
      }
    }
  }

  const secretPatterns = [
    { label: 'Private Key Block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { label: 'AWS Access Key', re: /\bAKIA[0-9A-Z]{16}\b/ },
    { label: 'GitHub PAT', re: /\bghp_[A-Za-z0-9]{36}\b/ },
    { label: 'Google API Key', re: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
  ];

  for (const full of allFiles) {
    const rel = path.relative(root, full).replace(/\\/g, '/');
    if (rel === 'scripts/security-check.mjs' || rel.endsWith('.md')) continue;
    const content = readTextSafe(full);
    if (!content) continue;
    for (const pat of secretPatterns) {
      if (pat.re.test(content)) {
        findings.push({
          severity: 'CRITICAL',
          category: 'Secret Exposure',
          file: rel,
          message: `Potential hardcoded ${pat.label} found in repository file.`,
        });
      }
    }
  }

  return findings;
}

function checkPhpRiskIfPresent(root, ecosystems) {
  const findings = [];
  if (!ecosystems.includes('php')) return findings;

  const composer = readJsonSafe(path.join(root, 'composer.json'));
  const phpReq = String(composer?.require?.php || '');
  findings.push({
    severity: 'CRITICAL',
    category: 'PHP / 2026 php2shell Advisory',
    file: composer ? 'composer.json' : 'PHP sources',
    message: `PHP detected (constraint: "${phpReq || 'unspecified'}"). Verify server runtime is >= 8.5.12 or >= 8.4 patched line against CVE-2026-109618 & CVE-2026-109619 (CISA php2shell unauthenticated RCE).`,
  });
  return findings;
}

function buildMarkdownReport(summary) {
  const lines = [
    `# Automated Security Sentinel Report`,
    '',
    `- **Generated (UTC):** ${summary.timestamp}`,
    `- **Detected Ecosystems:** ${summary.ecosystems.join(', ') || 'Generic'}`,
    `- **Packages Audited:** ${summary.osvScanned} via OSV.dev${summary.npmAudit ? ` (${summary.npmAudit.total} npm audit findings: ${summary.npmAudit.critical} critical, ${summary.npmAudit.high} high, ${summary.npmAudit.moderate} moderate)` : ''}`,
    `- **Findings:** ${summary.counts.CRITICAL} critical, ${summary.counts.HIGH} high, ${summary.counts.MEDIUM} medium`,
    '',
  ];

  if (summary.findings.length === 0) {
    lines.push('## Status: PASS — 0 Unmitigated Security Findings Detected', '');
  } else {
    lines.push('## Active Findings', '', '| Severity | Category | Target | Details |', '| --- | --- | --- | --- |');
    for (const f of summary.findings) {
      lines.push(`| **${f.severity}** | ${f.category} | \`${f.file}\` | ${f.message} |`);
    }
    lines.push('');
  }

  if (summary.nodeInfo) {
    lines.push('## Runtime Release Status (Node.js)', '');
    lines.push(`- **Local Runtime:** \`${summary.nodeInfo.currentNode}\`${summary.nodeInfo.currentLineLatest ? ` (Latest on line: \`${summary.nodeInfo.currentLineLatest.version}\`)` : ''}`);
    if (summary.nodeInfo.lts22Latest || summary.nodeInfo.lts24Latest) {
      lines.push(
        `- **Latest Active LTS Lines:** Node 22: \`${summary.nodeInfo.lts22Latest?.version || 'n/a'}\`, Node 24: \`${summary.nodeInfo.lts24Latest?.version || 'n/a'}\``,
      );
    }
    if (summary.nodeInfo.workflowMajors.length > 0) {
      lines.push(`- **CI Workflow Node Majors:** ${summary.nodeInfo.workflowMajors.map((m) => `\`v${m}\``).join(', ')}`);
    }
    lines.push('');
  }

  if (summary.cbom.length > 0) {
    lines.push('## Cryptographic Bill of Materials (2026 PQC Posture)', '');
    for (const item of summary.cbom) {
      lines.push(`- ${item}`);
    }
    lines.push('');
  }

  if (summary.kev) {
    lines.push(
      `## Live CISA KEV Feed (Catalog ${summary.kev.catalogVersion}, last 90 days: ${summary.kev.recentCount90d} entries)`,
      '',
    );
    lines.push(`- **Unmitigated Active KEV Matches:** ${summary.kev.relevant.length}`);
    for (const k of summary.kev.relevant) {
      lines.push(`  - **${k.cveID}** (${k.vendor} ${k.product}, added ${k.dateAdded}): ${k.name}`);
    }
    if (summary.kev.mitigated.length > 0) {
      lines.push('', '### Stack KEVs Already Patched / Mitigated', '');
      for (const k of summary.kev.mitigated) {
        lines.push(`- \`${k.cveID}\` (${k.vendor} ${k.product}): ${k.mitigationNote}`);
      }
    }
    if (summary.kev.globalNotable.length > 0) {
      lines.push('', '### Recent Global KEV Triage (Not Applicable to Current Stack)', '');
      for (const k of summary.kev.globalNotable.slice(0, 5)) {
        lines.push(`- \`${k.cveID}\` — ${k.vendor} ${k.product} (${k.dateAdded})`);
      }
    }
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const allFiles = walkFiles(opts.root);
  const ecosystems = detectEcosystems(opts.root, allFiles);
  const { packages: lockPackages, byName: pkgMap } = collectLockfilePackages(opts.root);
  const npmAudit = runNpmAudit(opts.root);

  const findings = [];

  if (npmAudit) {
    if (npmAudit.critical > 0 || npmAudit.high > 0) {
      findings.push({
        severity: npmAudit.critical > 0 ? 'CRITICAL' : 'HIGH',
        category: 'npm audit',
        file: 'package-lock.json',
        message: `${npmAudit.critical} critical and ${npmAudit.high} high npm vulnerabilities detected.`,
      });
    } else if (npmAudit.moderate > 0) {
      findings.push({
        severity: 'MEDIUM',
        category: 'npm audit',
        file: 'package-lock.json',
        message: `${npmAudit.moderate} moderate npm vulnerabilities detected.`,
      });
    }
  }

  let osvScanned = 0;
  let osvVulnIds = new Set();
  let kev = null;
  let nodeInfo = null;

  if (!opts.offline) {
    const osvRes = await queryOsvBatch(lockPackages);
    osvScanned = osvRes.scanned;
    osvVulnIds = osvRes.osvVulnIds;
    for (const v of osvRes.findings) {
      findings.push({
        severity: 'HIGH',
        category: 'OSV.dev Live Advisory',
        file: v.package,
        message: `Unpatched advisory ${v.id} (${v.ecosystem}) reported by OSV.dev.`,
      });
    }
    for (const err of osvRes.errors) {
      findings.push({
        severity: 'MEDIUM',
        category: 'OSV.dev Connectivity',
        file: 'network',
        message: `Live OSV batch query skipped/partial: ${err}`,
      });
    }

    try {
      kev = await checkCisaKev(opts.root, ecosystems, pkgMap, osvVulnIds);
      for (const k of kev.relevant) {
        findings.push({
          severity: 'HIGH',
          category: 'CISA KEV Match',
          file: k.cveID,
          message: `Active CISA KEV matches project stack (${k.vendor} ${k.product}, added ${k.dateAdded}): ${k.name}`,
        });
      }
    } catch (err) {
      findings.push({
        severity: 'MEDIUM',
        category: 'CISA KEV Connectivity',
        file: 'network',
        message: `Could not fetch CISA KEV feed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    try {
      nodeInfo = await checkNodeReleases(opts.root);
    } catch {
      // Non-blocking runtime metadata lookup
    }
  }

  const ciRes = auditWorkflowsAndRuntimes(opts.root);
  findings.push(...ciRes.findings);

  const cryptoRes = auditCryptoAndPqc(opts.root, allFiles);
  findings.push(...cryptoRes.findings);

  findings.push(...auditWebHeadersAndSecrets(opts.root, allFiles));
  findings.push(...checkPhpRiskIfPresent(opts.root, ecosystems));

  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0 };
  for (const f of findings) {
    if (f.severity === 'CRITICAL') counts.CRITICAL += 1;
    else if (f.severity === 'HIGH') counts.HIGH += 1;
    else counts.MEDIUM += 1;
  }

  const summary = {
    timestamp: new Date().toISOString(),
    ecosystems,
    osvScanned,
    npmAudit,
    nodeInfo,
    kev,
    cbom: cryptoRes.cbom,
    counts,
    findings,
  };

  const md = buildMarkdownReport(summary);
  if (opts.markdown) {
    fs.writeFileSync(path.resolve(opts.markdown), md, 'utf8');
  }
  if (opts.json) {
    fs.writeFileSync(
      path.resolve(opts.json),
      JSON.stringify(summary, null, 2),
      'utf8',
    );
  }

  console.log(md);

  if (opts.strict && (counts.CRITICAL > 0 || counts.HIGH > 0)) {
    process.exitCode = 1;
  }
}

await main();

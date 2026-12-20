#!/usr/bin/env node
import { spawn } from 'node:child_process';

const HOST = '127.0.0.1';
const PORT = 4173;
const URL = `http://${HOST}:${PORT}/`;
const WAIT_TIMEOUT_MS = 20_000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Preview server still starting
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function killProcessTree(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // Already exited
    }
  }
}

function runCommand(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
}

async function main() {
  const preview = spawn(
    'npx',
    ['vite', 'preview', '--host', HOST, '--port', String(PORT), '--strictPort'],
    { stdio: 'pipe', detached: true },
  );

  let previewStderr = '';
  preview.stderr.on('data', (chunk) => {
    previewStderr += chunk.toString();
  });

  const cleanup = () => killProcessTree(preview);
  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(143);
  });

  try {
    await waitForServer(URL, WAIT_TIMEOUT_MS);
    const code = await runCommand('python3', ['-u', 'e2e/run_qa.py']);
    if (code !== 0) {
      process.exitCode = code;
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    if (previewStderr.trim()) {
      console.error(previewStderr.trim());
    }
    process.exitCode = 1;
  } finally {
    cleanup();
    await sleep(300);
    if (preview.exitCode === null) {
      try {
        process.kill(-preview.pid, 'SIGKILL');
      } catch {
        // Already exited
      }
    }
  }
}

main();

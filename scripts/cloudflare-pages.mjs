#!/usr/bin/env node
/**
 * Cloudflare Pages direct-upload deployment.
 *
 * No custom domain is required: Cloudflare returns a *.pages.dev URL immediately.
 *
 * Usage:
 *   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... \
 *   node scripts/cloudflare-pages.mjs --dir ./out --project my-site
 *
 *   # preview branch
 *   ... --branch preview/my-change
 *
 *   # verify the archive without calling Cloudflare
 *   ... --dir ./out --project my-site --dry-run
 *
 *   # roll back to a previous deployment id
 *   ... --project my-site --rollback <deployment-id>
 */
import { existsSync, promises as fs } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import JSZip from 'jszip';

// Load local credentials from .env when the script is run from the repo root.
if (existsSync('.env') && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile('.env');
  } catch {
    /* ignore malformed env */
  }
}

const API = 'https://api.cloudflare.com/client/v4';
const args = process.argv.slice(2);

function arg(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function sanitizeProject(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 58);
}

const token = process.env.CLOUDFLARE_API_TOKEN;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const project = sanitizeProject(arg('--project') ?? process.env.CLOUDFLARE_PAGES_PROJECT);
const branch = arg('--branch') ?? 'main';
const directory = path.resolve(arg('--dir') ?? 'out');
const dryRun = args.includes('--dry-run');
const rollbackId = arg('--rollback');

if (!project) {
  fail('A Pages project name is required: --project my-site');
}

if (dryRun) {
  const summary = await buildArchive(directory);
  console.log('\nCloudflare Pages dry run');
  console.log(`  project : ${project}`);
  console.log(`  branch  : ${branch}`);
  console.log(`  files   : ${summary.files}`);
  console.log(`  bytes   : ${summary.bytes}`);
  console.log('  archive : valid (not uploaded)');
  console.log('  url     : https://<deployment>.<project>.pages.dev\n');
  process.exit(0);
}

if (!token) fail('CLOUDFLARE_API_TOKEN is not set. Create a token with Pages:Edit permission.');
if (!accountId) fail('CLOUDFLARE_ACCOUNT_ID is not set.');

async function cloudflare(pathname, options = {}) {
  const response = await fetch(`${API}${pathname}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers ?? {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const detail = payload.errors?.map((error) => error.message).join('; ') || response.statusText;
    const error = new Error(`${response.status} ${detail}`);
    error.status = response.status;
    throw error;
  }
  return payload.result;
}

async function addDirectory(zip, base, relative = '') {
  const entries = await fs.readdir(path.join(base, relative), { withFileTypes: true });
  for (const entry of entries) {
    const next = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (['node_modules', '.git', '.wrangler'].includes(entry.name)) continue;
      await addDirectory(zip, base, next);
    } else if (entry.isFile()) {
      if (entry.name.endsWith('.map')) continue;
      zip.file(next, await fs.readFile(path.join(base, next)));
    }
  }
}

async function buildArchive(base) {
  let exists = true;
  try {
    await fs.access(base);
  } catch {
    exists = false;
  }
  if (!exists) fail(`Build directory not found: ${base}. Run the project build first.`);

  const zip = new JSZip();
  await addDirectory(zip, base);
  const files = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  if (files.length === 0) fail(`Build directory is empty: ${base}`);

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  return { buffer, files: files.length, bytes: buffer.byteLength };
}

async function main() {
  console.log('\nCloudflare Pages deploy');
  let verify;
  try {
    verify = await cloudflare('/user/tokens/verify');
  } catch {
    // Account-owned tokens (cfat_…) verify under the account endpoint.
    verify = await cloudflare(`/accounts/${accountId}/tokens/verify`);
  }
  console.log(`  token   : ${verify.status}`);

  try {
    await cloudflare(`/accounts/${accountId}`);
  } catch (error) {
    // Some Pages:Edit tokens cannot read account metadata; the project call below
    // will fail clearly if the account id or permissions are actually wrong.
    console.warn(`  account : metadata not readable (${error.message}); continuing`);
  }

  if (rollbackId) {
    await cloudflare(
      `/accounts/${accountId}/pages/projects/${project}/deployments/${rollbackId}/rollback`,
      { method: 'POST' },
    );
    console.log(`  rollback: deployment ${rollbackId} is now live`);
    console.log(`  url     : https://${project}.pages.dev\n`);
    return;
  }

  try {
    await cloudflare(`/accounts/${accountId}/pages/projects/${project}`);
  } catch (error) {
    if (error.status !== 404) throw error;
    console.log(`  creating Pages project "${project}"…`);
    await cloudflare(`/accounts/${accountId}/pages/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: project, production_branch: branch }),
    });
  }

  const archive = await buildArchive(directory);
  console.log(`  archive : ${archive.files} files · ${(archive.bytes / 1024).toFixed(1)} KB`);

  // Wrangler owns Cloudflare's direct-upload manifest/asset protocol. Doing that
  // by hand is version-sensitive, so we delegate only this step to the official CLI.
  const wrangler = await runWrangler([
    'pages',
    'deploy',
    directory,
    '--project-name',
    project,
    '--branch',
    branch,
    '--commit-dirty=true',
  ]);

  if (wrangler.code !== 0) {
    throw new Error(
      `wrangler exited ${wrangler.code}: ${(wrangler.output || '').slice(-1200)}`,
    );
  }

  const match = wrangler.output.match(/https:\/\/[a-z0-9.-]+\.pages\.dev/i);
  const url = match?.[0] ?? `https://${project}.pages.dev`;
  console.log(`  url     : ${url}`);

  let deploymentId = null;
  try {
    const deployments = await cloudflare(
      `/accounts/${accountId}/pages/projects/${project}/deployments?per_page=10`,
    );
    const latest = deployments?.find((item) => item.url === url) ?? deployments?.[0];
    deploymentId = latest?.id ?? null;
    if (deploymentId) console.log(`  deploy  : ${deploymentId}`);
  } catch {
    /* rollback id is optional */
  }

  let verified = false;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const response = await fetch(url, { redirect: 'follow' });
      if (response.ok) {
        verified = true;
        console.log(`  verify  : HTTP ${response.status} (attempt ${attempt})`);
        break;
      }
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  if (!verified) {
    console.warn('  verify  : the URL did not return 2xx yet. Check the Cloudflare dashboard.');
  }

  console.log(`\n✔ Deployment ready: ${url}\n`);
  console.log(
    `Rollback: node scripts/cloudflare-pages.mjs --project ${project} --rollback ${deploymentId ?? '<deployment-id>'}\n`,
  );
}

function runWrangler(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['wrangler', ...args], {
      env: {
        ...process.env,
        CI: '1',
        WRANGLER_SEND_METRICS: 'false',
        CLOUDFLARE_API_TOKEN: token,
        CLOUDFLARE_ACCOUNT_ID: accountId,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}

main().catch(async (error) => {
  console.error(`\n✖ Deployment failed: ${error.message}\n`);
  process.exit(1);
});

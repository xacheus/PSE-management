#!/usr/bin/env node
/**
 * PSE Businesses — live monitoring verification.
 *
 * Runs the SAME read-only path the deployed monitoring engine uses, against the
 * real business databases, and reports exactly what worked and what did not.
 * This is the credentialed test step: it must be run where the monitoring
 * service-account keys are available (normally the Functions environment, a
 * secure workstation, or CI with Secret Manager access).
 *
 *   cd functions && npm ci
 *   node ../scripts/verify-monitoring.mjs            # every business
 *   node ../scripts/verify-monitoring.mjs cmt        # one business
 *   node ../scripts/verify-monitoring.mjs --json     # machine-readable output
 *
 * Credentials are read from the process environment, or from functions/.env
 * when present. Keys are never printed, logged or written anywhere.
 *
 * Exit code 0 = every requested business was reachable and readable.
 */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  const text = readFileSync(path, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const key = match[1];
    let value = match[2];
    if (/^".*"$/.test(value) || /^'.*'$/.test(value)) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(join(repoRoot, 'functions', '.env'));

const { initializeApp, getApps, cert } = await import('firebase-admin/app').catch(() => {
  console.error(
    '\nfirebase-admin is required. Run:\n  cd functions && npm ci\n  node ../scripts/verify-monitoring.mjs\n',
  );
  process.exit(2);
});
const { getFirestore } = await import('firebase-admin/firestore');

const { BUSINESSES } = await import('../functions/src/monitoring/registry.js');
const { readOnly } = await import('../functions/src/monitoring/readOnly.js');
const { parseServiceAccount } = await import('../functions/src/monitoring/connections.js');

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const requested = args.filter((arg) => !arg.startsWith('--'));
const targets = requested.length
  ? BUSINESSES.filter((business) => requested.includes(business.slug))
  : BUSINESSES;

function explain(error) {
  const code = error?.code ?? error?.status ?? '';
  const message = String(error?.message || error);
  if (String(code) === '7' || /PERMISSION_DENIED|permission/i.test(message)) {
    return `${message} — grant the read-only role: roles/datastore.viewer (and roles/monitoring.viewer for metrics) to this service account on the source project.`;
  }
  if (String(code) === '5' || /NOT_FOUND/i.test(message)) {
    return `${message} — the Firestore database was not found in the source project, or the API is disabled.`;
  }
  if (/invalid_grant|invalid_client|key.*invalid|DECODER/i.test(message)) {
    return `${message} — the service-account key is invalid, revoked or belongs to another project. Issue a new key.`;
  }
  if (/project/i.test(message) && /mismatch|belongs/i.test(message)) {
    return message;
  }
  return message;
}

async function verify(business) {
  const result = {
    business: business.slug,
    name: business.name,
    projectId: business.projectId,
    credential: 'missing',
    reachable: false,
    collections: [],
    errors: [],
  };

  const { configured, validFormat, account } = parseServiceAccount(process.env[business.credentialEnv]);
  result.credential = !configured ? 'missing' : validFormat ? 'valid' : 'malformed';
  if (!configured) {
    result.errors.push(`No credential in ${business.credentialEnv}. Configure the read-only service-account key.`);
    return result;
  }
  if (!validFormat || !account) {
    result.errors.push(`${business.credentialEnv} is set but is not a valid service-account JSON key.`);
    return result;
  }
  if (account.project_id && account.project_id !== business.projectId) {
    result.errors.push(
      `Credential belongs to "${account.project_id}" but this business is "${business.projectId}". Use the matching key.`,
    );
    return result;
  }

  const appName = `verify-${business.slug}`;
  const app = getApps().find((existing) => existing.name === appName)
    || initializeApp({ credential: cert(account), projectId: business.projectId }, appName);
  const db = readOnly(getFirestore(app), business.shortName);

  try {
    const refs = await db.listCollections();
    result.reachable = true;
    for (const ref of refs) {
      const entry = { collection: ref.id, documents: null, readable: false, error: null };
      try {
        const countSnap = await ref.count().get();
        entry.documents = Number(countSnap.data().count) || 0;
        const sample = await ref.limit(1).get();
        // Reading one document proves document-level read permission.
        sample.forEach(() => {
          entry.readable = true;
        });
        if (sample.empty) entry.readable = true;
      } catch (error) {
        entry.error = explain(error);
        result.errors.push(`${ref.id}: ${entry.error}`);
      }
      result.collections.push(entry);
    }
  } catch (error) {
    result.errors.push(explain(error));
  }

  return result;
}

const results = [];
for (const business of targets) {
  // Sequential on purpose: keeps the source projects under their API quotas.
  results.push(await verify(business));
}

if (jsonMode) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const result of results) {
    console.log(`\n=== ${result.name} (${result.projectId}) ===`);
    console.log(`Credential: ${result.credential} · Source reachable: ${result.reachable ? 'yes' : 'no'}`);
    for (const collection of result.collections) {
      const status = collection.error ? 'READ ERROR' : collection.readable ? 'ok' : 'not read';
      console.log(
        `  ${collection.collection.padEnd(28)} ${String(collection.documents ?? '—').padStart(8)} docs  ${status}`,
      );
      if (collection.error) console.log(`      ↳ ${collection.error}`);
    }
    if (!result.collections.length && result.errors.length) {
      for (const error of result.errors) console.log(`  ! ${error}`);
    }
  }
  const failed = results.filter((result) => !result.reachable || result.errors.length);
  console.log(
    `\n${results.length - failed.length}/${results.length} businesses fully verified.` +
      (failed.length ? ` Needs attention: ${failed.map((f) => f.business).join(', ')}` : ''),
  );
}

process.exit(results.every((result) => result.reachable && result.errors.length === 0) ? 0 : 1);

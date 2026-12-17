import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// Export only an allowlist. Raw errors, traces, HTTP bodies, credentials and screenshots stay local.
const unit = JSON.parse(fs.readFileSync('.runtime/fr-vitest.json', 'utf8'));
const browser = JSON.parse(fs.readFileSync('test-results/e2e-results.json', 'utf8'));
const checks = JSON.parse(fs.readFileSync('.runtime/fr-checks.json', 'utf8'));
assert(unit.success && unit.numFailedTests === 0 && unit.numPendingTests === 0);
assert(browser.stats.unexpected === 0 && browser.stats.skipped === 0 && browser.stats.flaky === 0);
assert((browser.errors || []).length === 0);
for (const name of ['lint', 'typecheck', 'build']) assert.equal(checks[name]?.exitCode, 0);

const unitCases = unit.testResults.flatMap((suite) =>
  suite.assertionResults.map((item) => ({
    file: path.relative(process.cwd(), suite.name).replaceAll('\\', '/'),
    title: item.fullName,
    status: item.status,
    durationMs: item.duration,
  })),
);
const e2eCases = [];
function collect(suites) {
  for (const suite of suites || []) {
    for (const spec of suite.specs || [])
      for (const test of spec.tests || [])
        e2eCases.push({
          file: spec.file.replaceAll('\\', '/'),
          title: spec.title,
          status: test.status,
          durationMs: test.results.reduce((sum, item) => sum + item.duration, 0),
        });
    collect(suite.suites);
  }
}
collect(browser.suites);
assert(unitCases.every((item) => item.status === 'passed'));
assert(
  e2eCases.length === browser.stats.expected &&
    e2eCases.every((item) => item.status === 'expected'),
);
const sources = [];
function walk(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const name = dir + '/' + item.name;
    if (item.isDirectory()) walk(name);
    else if (/\.(ts|tsx|mts|mjs|css|json|prisma|sql|toml|py)$/.test(name)) sources.push(name);
  }
}
for (const dir of ['src', 'prisma', 'tests', 'scripts']) walk(dir);
for (const name of [
  'package.json',
  'package-lock.json',
  'next.config.ts',
  'playwright.config.ts',
  'vitest.config.mts',
  'tsconfig.json',
  'eslint.config.mjs',
  'postcss.config.mjs',
  'prisma.config.ts',
])
  sources.push(name);
const hash = createHash('sha256');
for (const name of sources.sort())
  hash
    .update(name + '\0')
    .update(fs.readFileSync(name))
    .update('\0');
const evidence = {
  generatedAt: new Date().toISOString(),
  runtime: {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    database: 'MySQL cinestar_test',
    timezone: 'Asia/Ho_Chi_Minh',
  },
  sourceDigest: { algorithm: 'sha256', value: hash.digest('hex'), files: sources.length },
  checks: Object.fromEntries(
    ['lint', 'typecheck', 'build'].map((name) => [
      name,
      { exitCode: checks[name].exitCode, completedAt: checks[name].completedAt },
    ]),
  ),
  unitIntegration: {
    total: unit.numTotalTests,
    passed: unit.numPassedTests,
    failed: unit.numFailedTests,
    cases: unitCases,
  },
  e2e: {
    total: e2eCases.length,
    passed: browser.stats.expected,
    failed: browser.stats.unexpected,
    skipped: browser.stats.skipped,
    durationMs: browser.stats.duration,
    cases: e2eCases,
  },
  limits: [
    'No real money transfer or live merchant/Sandbox bank transaction was performed.',
    'Native Windows execution, physical camera and SMTP delivery were not verified.',
  ],
};
fs.mkdirSync('docs/evidence', { recursive: true });
fs.writeFileSync('docs/evidence/functional-tests.json', JSON.stringify(evidence, null, 2) + '\n');
console.log(
  JSON.stringify({
    unitIntegration: evidence.unitIntegration.total,
    e2e: evidence.e2e.total,
    sourceDigest: evidence.sourceDigest.value,
  }),
);

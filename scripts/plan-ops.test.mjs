import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLAN_OPS = join(ROOT, 'skills', 'review-fix-plan', 'scripts', 'plan-ops.mjs');

function runOps(args, cwd) {
  return spawnSync(process.execPath, [PLAN_OPS, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function initTempRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'plan-ops-test-'));
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir });
  writeFileSync(join(dir, 'README.md'), '# Temp Repo\n', 'utf8');
  execFileSync('git', ['add', 'README.md'], { cwd: dir });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir });
  return dir;
}

function parseKv(stdout) {
  const map = {};

  for (const line of stdout.trim().split(/\r?\n/)) {
    const eq = line.indexOf('=');

    if (eq > 0 && !line.startsWith(' ') && !line.includes(' | ')) {
      map[line.slice(0, eq)] = line.slice(eq + 1);
    }
  }

  return map;
}

test('setup preserves .tsx/.jsx extensions without truncation, extracts symbols, discovers rules, and appends Plan/Spec Line Maps', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, 'src', 'app'), { recursive: true });
    mkdirSync(join(repo, 'src', 'components', 'tabs'), { recursive: true });
    mkdirSync(join(repo, 'src', 'lib'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'specs'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'plans'), { recursive: true });
    mkdirSync(join(repo, '.agents', 'rules'), { recursive: true });
    mkdirSync(join(repo, '.agents', 'skills', 'local-skill'), { recursive: true });

    writeFileSync(join(repo, 'AGENTS.md'), '# Root rules\n', 'utf8');
    writeFileSync(join(repo, '.agents', 'rules', 'custom.md'), '# Custom rule\n', 'utf8');
    writeFileSync(join(repo, '.agents', 'skills', 'local-skill', 'SKILL.md'), '# Local skill\n', 'utf8');
    writeFileSync(join(repo, 'SETUP.md'), '# Setup\n\nStep 1\n', 'utf8');
    writeFileSync(
      join(repo, 'src', 'app', 'page.tsx'),
      'export const dynamic = "force-dynamic";\n\nexport default async function HomePage() {\n  return null;\n}\n',
      'utf8',
    );
    writeFileSync(
      join(repo, 'src', 'components', 'tabs', 'TodayTab.tsx'),
      'export interface TodayTabProps { now: Date; }\nexport function TodayTab() { return null; }\n',
      'utf8',
    );
    writeFileSync(
      join(repo, 'src', 'lib', 'pregnancy.ts'),
      'export function getPregnancyProgress() { return {}; }\n',
      'utf8',
    );
    writeFileSync(
      join(repo, 'docs', 'superpowers', 'specs', '2026-12-22-demo-design.md'),
      ['# Demo Spec', '', '## 1. Goals', 'Goal text.', '', '## 2. Contract Map', 'Details.', ''].join('\n'),
      'utf8',
    );

    const planRel = 'docs/superpowers/plans/2026-12-22-demo.md';
    writeFileSync(
      join(repo, planRel),
      [
        '# Demo Implementation Plan',
        '',
        '**Spec:** `docs/superpowers/specs/2026-12-22-demo-design.md`',
        '',
        '## Global Constraints',
        '- Keep `SETUP.md` updated.',
        '',
        '### Task 1: Core & UI',
        '**Files:**',
        '- Create: `supabase/migrations/004_demo.sql`',
        '- Modify: `src/app/page.tsx:1-5`, `src/components/tabs/TodayTab.tsx`, `src/lib/pregnancy.ts`',
        '',
        '- [ ] **Step 1: Write failing test**',
        'Run: `npx vitest run src/lib/pregnancy.ts`',
        '',
        '```ts',
        '// Fenced path `src/fake/ignored.tsx` must be ignored',
        '```',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', planRel, scratch], repo);
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);

    assert.equal(kv.PLAN_PATH, planRel);
    assert.equal(kv.SPEC_PATH, 'docs/superpowers/specs/2026-12-22-demo-design.md');
    assert.equal(kv.SPEC_LINES, '7');
    assert.equal(existsSync(join(scratch, 'iter-1-plan-before.md')), true);
    assert.deepEqual(kv.REPO_RULES.split(','), [
      '.agents/rules/custom.md',
      '.agents/skills/local-skill/SKILL.md',
      'AGENTS.md',
    ]);

    const indexText = readFileSync(join(scratch, 'repo-index.txt'), 'utf8');
    // Crucial regression guard: .tsx files MUST NOT be truncated to .ts, and Bytes column is present
    assert.ok(indexText.includes('Exists | Lines | Bytes | Path'), indexText);
    assert.ok(indexText.includes('true | 5 | 101 | src/app/page.tsx'), indexText);
    assert.ok(indexText.includes('  L1: export const dynamic = "force-dynamic";'), indexText);
    assert.ok(indexText.includes('true | 2 | 90 | src/components/tabs/TodayTab.tsx'), indexText);
    assert.ok(indexText.includes('  L1: export interface TodayTabProps { now: Date; }'), indexText);
    assert.ok(indexText.includes('true | 1 | 54 | src/lib/pregnancy.ts'), indexText);
    assert.ok(indexText.includes('true | 3 | 16 | SETUP.md'), indexText);
    assert.ok(indexText.includes('false | 0 | 0 | supabase/migrations/004_demo.sql'), indexText);
    assert.ok(!indexText.includes('src/app/page.ts\n'), 'Must not emit truncated .ts entry for .tsx file');
    assert.ok(!indexText.includes('src/fake/ignored.tsx'), 'Must ignore fenced paths');
    assert.deepEqual(kv.REPO_RULES_REFERENCED.split(','), [
      '.agents/rules/custom.md',
      'AGENTS.md',
    ]);
    assert.deepEqual(kv.REPO_RULES_OTHER.split(','), ['.agents/skills/local-skill/SKILL.md']);

    // Plan and Spec Line Maps must contain exact line numbers
    assert.ok(indexText.includes('## Plan Line Map (docs/superpowers/plans/2026-12-22-demo.md)'), indexText);
    assert.ok(indexText.includes('L8: ### Task 1: Core & UI'), indexText);
    assert.ok(indexText.includes('L13:   - [ ] **Step 1: Write failing test**'), indexText);
    assert.ok(indexText.includes('## Spec Line Map (docs/superpowers/specs/2026-12-22-demo-design.md)'), indexText);
    assert.ok(indexText.includes('L3: ## 1. Goals'), indexText);
    assert.ok(indexText.includes('L6: ## 2. Contract Map'), indexText);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('baseline verifies fast-path 0/0 (all-zero and medium/minor notes) and rejects malformed or Important reports', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    const planRel = 'docs/plan.md';
    writeFileSync(join(repo, planRel), '# Plan\n\n### Task 1: Work\nDo work.\n', 'utf8');

    // Case 1: All 0/0/0/0 with canonical None.
    writeFileSync(
      join(scratch, 'iter-2-lens-a.md'),
      '# Iter 2 Lens A\n- **Severity Summary:** Critical: 0, Important: 0, Medium: 0, Minor: 0\n\n## Findings\n\nNone.\n',
      'utf8',
    );
    writeFileSync(
      join(scratch, 'iter-2-lens-b.md'),
      '# Iter 2 Lens B\n- **Severity Summary:** Critical: 0, Important: 0, Medium: 0, Minor: 0\n\n## Findings\n\nNone.\n',
      'utf8',
    );

    const allZeroRes = runOps(
      ['baseline', planRel, scratch, '--iter', '2', '--lenses', 'a,b', '--check-fastpath'],
      repo,
    );
    assert.equal(allZeroRes.status, 0, allZeroRes.stderr);
    const allZeroKv = parseKv(allZeroRes.stdout);
    assert.equal(allZeroKv.FASTPATH_0_0, 'true');
    assert.equal(allZeroKv.FASTPATH_ALL_ZERO, 'true');
    assert.equal(allZeroKv.LENS_A_SUMMARY, 'C:0,I:0,M:0,N:0');

    // Case 2: 0 Critical/Important, 1 Medium -> FASTPATH_0_0=true, FASTPATH_ALL_ZERO=false, emits FASTPATH_NOTES
    writeFileSync(
      join(scratch, 'iter-2-lens-b.md'),
      '# Iter 2 Lens B\n- **Severity Summary:** Critical: 0, Important: 0, Medium: 1, Minor: 0\n\n## Findings\n\n### Medium\n1. Polish wording in Task 1.\n',
      'utf8',
    );

    const medRes = runOps(
      ['baseline', planRel, scratch, '--iter', '2', '--lenses', 'a,b', '--check-fastpath'],
      repo,
    );
    assert.equal(medRes.status, 0, medRes.stderr);
    const medKv = parseKv(medRes.stdout);
    assert.equal(medKv.FASTPATH_0_0, 'true');
    assert.equal(medKv.FASTPATH_ALL_ZERO, 'false');
    assert.ok(medRes.stdout.includes('FASTPATH_NOTES_START'));
    assert.ok(medRes.stdout.includes('1. Polish wording in Task 1.'));

    // Case 3: Summary says 0/0 but Findings body contains [Important] -> FASTPATH_0_0=false
    writeFileSync(
      join(scratch, 'iter-2-lens-b.md'),
      '# Iter 2 Lens B\n- **Severity Summary:** Critical: 0, Important: 0, Medium: 1, Minor: 0\n\n## Findings\n\n1. [Important] Missed contract mismatch.\n',
      'utf8',
    );

    const mismatchRes = runOps(
      ['baseline', planRel, scratch, '--iter', '2', '--lenses', 'a,b', '--check-fastpath'],
      repo,
    );
    assert.equal(mismatchRes.status, 0, mismatchRes.stderr);
    const mismatchKv = parseKv(mismatchRes.stdout);
    assert.equal(mismatchKv.FASTPATH_0_0, 'false');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('diff generates target-line-numbered iter-N-plan.diff, snapshots iter-(N+1)-plan-before.md, inlines small diffs, and exits 0', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    const planRel = 'docs/plan.md';
    writeFileSync(
      join(repo, planRel),
      ['# Plan', '', '### Task 1: Core', '- Old assertion line', '- Unchanged line', ''].join('\n'),
      'utf8',
    );

    const setupRes = runOps(['setup', planRel, scratch], repo);
    assert.equal(setupRes.status, 0, setupRes.stderr);

    // Edit plan file (simulating fixer-i1)
    writeFileSync(
      join(repo, planRel),
      ['# Plan', '', '### Task 1: Core', '- New fixed assertion line', '- Added extra guard line', '- Unchanged line', ''].join('\n'),
      'utf8',
    );

    const diffRes = runOps(['diff', planRel, scratch, '--iter', '1'], repo);
    assert.equal(diffRes.status, 0, diffRes.stderr);
    const kv = parseKv(diffRes.stdout);

    assert.equal(kv.DIFF_INLINED, 'true');
    assert.equal(kv.PLAN_LINES, '6');
    assert.equal(existsSync(join(scratch, 'iter-1-plan.diff')), true);
    assert.equal(existsSync(join(scratch, 'iter-2-plan-before.md')), true);
    assert.equal(
      readFileSync(join(scratch, 'iter-2-plan-before.md'), 'utf8'),
      readFileSync(join(repo, planRel), 'utf8'),
    );

    const diffBody = readFileSync(join(scratch, 'iter-1-plan.diff'), 'utf8');
    assert.ok(diffBody.includes('3| ### Task 1: Core'), diffBody);
    assert.ok(diffBody.includes('-|-- Old assertion line'), diffBody);
    assert.ok(diffBody.includes('4|+- New fixed assertion line'), diffBody);
    assert.ok(diffBody.includes('5|+- Added extra guard line'), diffBody);
    assert.ok(diffBody.includes('6| - Unchanged line'), diffBody);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('diff switches to --stat when exceeding inline byte limit and baseline reports --merged stats', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, 'docs', 'superpowers', 'plans'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'specs'), { recursive: true });

    writeFileSync(
      join(repo, 'docs', 'superpowers', 'specs', '2026-12-22-rel-design.md'),
      '# Rel Spec\n\n## 1. API\nBody.\n',
      'utf8',
    );

    const planRel = 'docs/superpowers/plans/2026-12-22-rel.md';
    writeFileSync(
      join(repo, planRel),
      '# Rel Plan\n\n**Spec:** [design](../specs/2026-12-22-rel-design.md)\n\n### Task 1: Big\nStart.\n',
      'utf8',
    );

    const setupKv = parseKv(runOps(['setup', planRel, scratch], repo).stdout);
    assert.equal(setupKv.SPEC_PATH, 'docs/superpowers/specs/2026-12-22-rel-design.md');

    const filler = 'Chi tiết kế hoạch rất dài để vượt quá ngưỡng inline 12000 bytes một cách chắc chắn. ';
    const bigPlan = [
      '# Rel Plan',
      '',
      '**Spec:** [design](../specs/2026-12-22-rel-design.md)',
      '',
      '### Task 1: Big',
      ...Array.from({ length: 160 }, (_, i) => `- Mục ${i + 1}: ${filler}`),
      '',
    ].join('\n');
    writeFileSync(join(repo, planRel), bigPlan, 'utf8');

    const diffRes = runOps(['diff', planRel, scratch, '--iter', '1'], repo);
    assert.equal(diffRes.status, 0, diffRes.stderr);
    const diffKv = parseKv(diffRes.stdout);
    assert.equal(diffKv.DIFF_INLINED, 'false');
    assert.ok(diffRes.stdout.includes('DIFF_STAT_START'));
    assert.ok(Number(diffKv.DIFF_BYTES) > 12000);

    const mergedPath = join(scratch, 'iter-1-merged-findings.md');
    writeFileSync(mergedPath, '# Merged\n\n## Verified Findings\n\n1. Item\n', 'utf8');
    const baseRes = runOps(['baseline', planRel, scratch, '--merged', mergedPath], repo);
    assert.equal(baseRes.status, 0, baseRes.stderr);
    const baseKv = parseKv(baseRes.stdout);
    assert.equal(baseKv.MERGED_EXISTS, 'true');
    assert.equal(baseKv.MERGED_LINES, '5');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('setup resolves file:/// spec links, uses 2-pass fair symbol budgeting without Python private helpers, deduplicates shorthand skills, and diff checks --fix-report', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, 'docs', 'superpowers', 'plans'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'specs'), { recursive: true });
    mkdirSync(join(repo, '.agents', 'skills', 'used-skill'), { recursive: true });
    mkdirSync(join(repo, '.agents', 'skills', 'unused-skill'), { recursive: true });
    mkdirSync(join(repo, 'scripts'), { recursive: true });
    mkdirSync(join(repo, 'video_studio', 'src'), { recursive: true });

    writeFileSync(join(repo, 'AGENTS.md'), '# Agents\n', 'utf8');
    writeFileSync(join(repo, '.agents', 'skills', 'used-skill', 'SKILL.md'), '# Used skill\n', 'utf8');
    writeFileSync(join(repo, '.agents', 'skills', 'unused-skill', 'SKILL.md'), '# Unused skill\n', 'utf8');

    // Create 6 large Python scripts with many private helpers + public functions that previously starved later TS files.
    const pyBody = [
      ...Array.from({ length: 25 }, (_, i) => `def _private_helper_${i}():\n    return ${i}\n`),
      ...Array.from({ length: 18 }, (_, i) => `def public_fn_${i}():\n    return ${i}\n`),
    ].join('\n');

    for (let k = 1; k <= 6; k += 1) {
      writeFileSync(join(repo, 'scripts', `script_${k}.py`), pyBody, 'utf8');
    }

    writeFileSync(
      join(repo, 'video_studio', 'src', 'types.ts'),
      'export interface TimelineData { scenes: string[]; }\nexport type SceneId = string;\n',
      'utf8',
    );

    const specAbs = join(repo, 'docs', 'superpowers', 'specs', '2026-12-22-uri-design.md');
    writeFileSync(specAbs, '# URI Spec\n\n## 1. Scope\nDetails.\n', 'utf8');

    const specPosix = specAbs.replaceAll('\\', '/');
    const specFileUri = specPosix.startsWith('/') ? `file://${specPosix}` : `file:///${specPosix}`;

    const planRel = 'docs/superpowers/plans/2026-12-22-uri.md';
    writeFileSync(
      join(repo, planRel),
      [
        '# URI Plan',
        '',
        `**Spec:** [2026-12-22-uri-design.md](${specFileUri})`,
        '',
        '### Task 1: Check files',
        '- Update `.agents/skills/used-skill/SKILL.md` (shorthand `used-skill/SKILL.md`).',
        '- Inspect `scripts/script_1.py`, `scripts/script_2.py`, `scripts/script_3.py`, `scripts/script_4.py`, `scripts/script_5.py`, `scripts/script_6.py`.',
        '- Verify `video_studio/src/types.ts`.',
        '',
      ].join('\n'),
      'utf8',
    );

    const setupRes = runOps(['setup', planRel, scratch], repo);
    assert.equal(setupRes.status, 0, setupRes.stderr);
    const kv = parseKv(setupRes.stdout);

    assert.equal(kv.SPEC_PATH, 'docs/superpowers/specs/2026-12-22-uri-design.md');
    assert.deepEqual(kv.REPO_RULES_REFERENCED.split(','), [
      '.agents/skills/used-skill/SKILL.md',
      'AGENTS.md',
    ]);
    assert.deepEqual(kv.REPO_RULES_OTHER.split(','), ['.agents/skills/unused-skill/SKILL.md']);

    const indexText = readFileSync(join(scratch, 'repo-index.txt'), 'utf8');
    // Late-alphabet TypeScript file and its exports MUST be present despite 6 large Python scripts before it.
    assert.ok(indexText.includes('video_studio/src/types.ts'), indexText);
    assert.ok(indexText.includes('  L1: export interface TimelineData { scenes: string[]; }'), indexText);
    // Private Python helpers must be excluded.
    assert.ok(!indexText.includes('_private_helper_0'), indexText);
    assert.ok(indexText.includes('def public_fn_0():'), indexText);
    // Shorthand skill path must not appear as a false missing file.
    assert.ok(!indexText.includes('false | 0 | 0 | used-skill/SKILL.md'), indexText);

    // Check --fix-report presence/absence detection in diff.
    const missingReport = join(scratch, 'iter-1-fix-report.md');
    const diffMissing = runOps(['diff', planRel, scratch, '--iter', '1', '--fix-report', missingReport], repo);
    assert.equal(diffMissing.status, 0, diffMissing.stderr);
    assert.equal(parseKv(diffMissing.stdout).FIX_REPORT_EXISTS, 'false');

    writeFileSync(missingReport, '# Fix Report\nFixed: 1\n', 'utf8');
    const diffPresent = runOps(['diff', planRel, scratch, '--iter', '1', '--fix-report', missingReport], repo);
    assert.equal(diffPresent.status, 0, diffPresent.stderr);
    const presentKv = parseKv(diffPresent.stdout);
    assert.equal(presentKv.FIX_REPORT_EXISTS, 'true');
    assert.equal(presentKv.FIX_REPORT_LINES, '2');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

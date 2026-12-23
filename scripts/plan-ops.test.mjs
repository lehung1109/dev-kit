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

test('setup resolves unique basenames, 1-hop relative imports, subproject manifests, and prioritizes plan-mentioned symbols', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, 'video_studio', 'src', 'bespoke'), { recursive: true });
    mkdirSync(join(repo, 'video_studio', 'src', 'qa'), { recursive: true });
    mkdirSync(join(repo, 'video_studio', 'node_modules', 'fake'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'plans'), { recursive: true });

    writeFileSync(join(repo, '.gitignore'), 'node_modules/\n', 'utf8');
    writeFileSync(join(repo, 'video_studio', 'package.json'), '{"name":"video_studio"}\n', 'utf8');
    writeFileSync(join(repo, 'video_studio', 'tsconfig.json'), '{"compilerOptions":{}}\n', 'utf8');
    writeFileSync(join(repo, 'video_studio', 'node_modules', 'fake', 'domProbe.ts'), 'export const ignored = 1;\n', 'utf8');

    writeFileSync(
      join(repo, 'video_studio', 'src', 'qa', 'domProbe.ts'),
      'export const OPACITY_CUTOFF = 0.05;\nexport function collectDomProbe() { return []; }\n',
      'utf8',
    );
    writeFileSync(
      join(repo, 'video_studio', 'src', 'qa', 'geometryQa.ts'),
      'export const LANDSCAPE_TOP_SAFE_MARGIN = 24;\nexport function getQaSafeZoneRect() { return null; }\n',
      'utf8',
    );
    writeFileSync(
      join(repo, 'video_studio', 'src', 'bespoke', 'frameMath.ts'),
      "import { getQaSafeZoneRect } from '../qa/geometryQa';\nexport function clamp(v: number) { return v; }\n",
      'utf8',
    );

    const manyTypes = [
      ...Array.from({ length: 24 }, (_, i) => `export type UnusedLegacyType${i} = string;`),
      'export type VoiceMode = "normal" | "narration";',
      'export interface TimelineData { scenes: string[]; }',
      '',
    ].join('\n');
    writeFileSync(join(repo, 'video_studio', 'src', 'types.ts'), manyTypes, 'utf8');

    const planRel = 'docs/superpowers/plans/2026-12-22-indexing.md';
    writeFileSync(
      join(repo, planRel),
      [
        '# Indexing Plan',
        '',
        '### Task 1: Check imports and types',
        '- Verify `video_studio/src/bespoke/frameMath.ts` and `domProbe.ts`.',
        '- Check `VoiceMode` and `TimelineData` in `video_studio/src/types.ts` plus `LANDSCAPE_TOP_SAFE_MARGIN`.',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', planRel, scratch], repo);
    assert.equal(res.status, 0, res.stderr);

    const indexText = readFileSync(join(scratch, 'repo-index.txt'), 'utf8');
    assert.ok(indexText.includes('video_studio/src/qa/domProbe.ts'), indexText);
    assert.ok(!indexText.includes('node_modules/fake/domProbe.ts'), indexText);
    assert.ok(indexText.includes('video_studio/src/qa/geometryQa.ts'), indexText);
    assert.ok(indexText.includes('LANDSCAPE_TOP_SAFE_MARGIN'), indexText);
    assert.ok(indexText.includes('.gitignore'), indexText);
    assert.ok(indexText.includes('video_studio/package.json'), indexText);
    assert.ok(indexText.includes('video_studio/tsconfig.json'), indexText);
    assert.ok(indexText.includes('L25: export type VoiceMode = "normal" | "narration";'), indexText);
    assert.ok(indexText.includes('L26: export interface TimelineData { scenes: string[]; }'), indexText);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('baseline and diff detect disjoint vs scope-overlapping HEAD changes and plan SHA mismatches', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, 'publishing', 'other_ep'), { recursive: true });
    mkdirSync(join(repo, 'docs'), { recursive: true });

    writeFileSync(join(repo, 'src', 'core.ts'), 'export const CORE = 1;\n', 'utf8');
    writeFileSync(join(repo, 'AGENTS.md'), '# Rules\n', 'utf8');
    const planRel = 'docs/plan.md';
    writeFileSync(join(repo, planRel), '# Plan\n\n### Task 1: Core\n- Update `src/core.ts`.\n', 'utf8');

    execFileSync('git', ['add', 'src/core.ts', 'AGENTS.md', planRel], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'add core and plan'], { cwd: repo });

    const setupKv = parseKv(runOps(['setup', planRel, scratch], repo).stdout);
    const iter1Head = setupKv.HEAD;
    const iter1Sha = setupKv.PLAN_SHA256;

    // 1. Unchanged HEAD & matching SHA
    const sameRes = runOps(
      ['baseline', planRel, scratch, '--since-head', iter1Head, '--expect-sha', iter1Sha],
      repo,
    );
    assert.equal(sameRes.status, 0, sameRes.stderr);
    const sameKv = parseKv(sameRes.stdout);
    assert.equal(sameKv.HEAD_CHANGED, 'false');
    assert.equal(sameKv.HEAD_OVERLAPS_SCOPE, 'false');
    assert.equal(sameKv.PLAN_SHA_MATCHES, 'true');

    // 2. Parallel commit touching only an unrelated episode asset -> HEAD_OVERLAPS_SCOPE=false
    writeFileSync(join(repo, 'publishing', 'other_ep', 'diagram.svg'), '<svg/>\n', 'utf8');
    execFileSync('git', ['add', 'publishing/other_ep/diagram.svg'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'unrelated episode asset'], { cwd: repo });

    writeFileSync(join(repo, planRel), '# Plan\n\n### Task 1: Core\n- Update `src/core.ts` safely.\n', 'utf8');
    const disjointDiff = runOps(['diff', planRel, scratch, '--iter', '1', '--since-head', iter1Head], repo);
    assert.equal(disjointDiff.status, 0, disjointDiff.stderr);
    const disjointKv = parseKv(disjointDiff.stdout);
    assert.equal(disjointKv.HEAD_CHANGED, 'true');
    assert.equal(disjointKv.HEAD_CHANGED_FILES, 'publishing/other_ep/diagram.svg');
    assert.equal(disjointKv.HEAD_OVERLAPS_SCOPE, 'false');

    const shaDriftRes = runOps(
      ['baseline', planRel, scratch, '--expect-head', iter1Head, '--expect-sha', iter1Sha],
      repo,
    );
    assert.equal(shaDriftRes.status, 0, shaDriftRes.stderr);
    const shaDriftKv = parseKv(shaDriftRes.stdout);
    assert.equal(shaDriftKv.PLAN_SHA_MATCHES, 'false');
    assert.equal(shaDriftKv.HEAD_OVERLAPS_SCOPE, 'false');

    // 3. Commit touching an indexed code file -> HEAD_OVERLAPS_SCOPE=true
    writeFileSync(join(repo, 'src', 'core.ts'), 'export const CORE = 2;\n', 'utf8');
    execFileSync('git', ['add', 'src/core.ts'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'modify indexed file'], { cwd: repo });

    const overlapRes = runOps(['baseline', planRel, scratch, '--since-head', iter1Head], repo);
    assert.equal(overlapRes.status, 0, overlapRes.stderr);
    const overlapKv = parseKv(overlapRes.stdout);
    assert.equal(overlapKv.HEAD_CHANGED, 'true');
    assert.equal(overlapKv.HEAD_OVERLAPS_SCOPE, 'true');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('setup condenses multi-line signatures, TS type fields, Python CLI flags/constants, and matches domain-triggered skills', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, '.agents', 'skills', 'creating-bespoke-videos'), { recursive: true });
    mkdirSync(join(repo, '.agents', 'skills', 'unrelated-skill'), { recursive: true });
    mkdirSync(join(repo, 'scripts'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'plans'), { recursive: true });

    writeFileSync(
      join(repo, 'AGENTS.md'),
      [
        '# Rules',
        '- Bespoke video skill: `.agents/skills/creating-bespoke-videos/SKILL.md` and `bespoke_style_ledger.json` (`bespoke_stage`).',
        '- Unrelated skill: `.agents/skills/unrelated-skill/SKILL.md` (`publish_ops.py`).',
        '',
      ].join('\n'),
      'utf8',
    );
    writeFileSync(
      join(repo, '.agents', 'skills', 'creating-bespoke-videos', 'SKILL.md'),
      [
        '---',
        'name: creating-bespoke-videos',
        'description: Build bespoke_stage episode videos and custom Stage.tsx components.',
        '---',
        '# Bespoke Videos',
        '',
      ].join('\n'),
      'utf8',
    );
    writeFileSync(
      join(repo, '.agents', 'skills', 'unrelated-skill', 'SKILL.md'),
      [
        '---',
        'name: unrelated-skill',
        'description: Manage publish_ops.py and channels_config.json schedules.',
        '---',
        '# Unrelated',
        '',
      ].join('\n'),
      'utf8',
    );
    writeFileSync(
      join(repo, 'scripts', 'sync_drive.py'),
      [
        'EPISODE_GROUPS: tuple[str, ...] = (',
        '    "artwork",',
        '    "audio",',
        '    "video",',
        ')',
        '',
        'def run_sync(',
        '    episode: str,',
        '    dry_run: bool = False,',
        ') -> int:',
        '    return 0',
        '',
        'def main():',
        '    parser.add_argument("--episode", required=True)',
        '    parser.add_argument("--groups", default="artwork")',
        '    parser.add_argument("--dry-run", action="store_true")',
        '',
      ].join('\n'),
      'utf8',
    );
    writeFileSync(
      join(repo, 'src', 'types.ts'),
      [
        'export type StageProps = {',
        '  readonly timeline: string;',
        '  fps: number;',
        '  hideOverlays?: boolean;',
        '};',
        '',
        'export function resolveFrame(',
        '  frame: number,',
        '  fps: number,',
        '): number {',
        '  return frame / fps;',
        '}',
        '',
      ].join('\n'),
      'utf8',
    );

    const planRel = 'docs/superpowers/plans/2026-12-23-domain.md';
    // Intentionally omits the literal slug "creating-bespoke-videos" while referencing bespoke_stage + Stage.tsx
    writeFileSync(
      join(repo, planRel),
      [
        '# Domain Plan',
        '',
        '### Task 1: Build stage',
        '- Use `presentation_mode: "bespoke_stage"` in `Stage.tsx` and update `bespoke_style_ledger.json`.',
        '- Verify `scripts/sync_drive.py` and `src/types.ts`.',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', planRel, scratch], repo);
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);

    assert.deepEqual(kv.REPO_RULES_REFERENCED.split(','), [
      '.agents/skills/creating-bespoke-videos/SKILL.md',
      'AGENTS.md',
    ]);
    assert.deepEqual(kv.REPO_RULES_OTHER.split(','), [
      '.agents/skills/unrelated-skill/SKILL.md',
    ]);

    const indexText = readFileSync(join(scratch, 'repo-index.txt'), 'utf8');
    assert.ok(indexText.includes('  CLI flags: --episode, --groups, --dry-run'), indexText);
    assert.ok(indexText.includes('  L1: EPISODE_GROUPS: tuple[str, ...] = ("artwork", "audio", "video")'), indexText);
    assert.ok(indexText.includes('  L7: def run_sync(episode: str, dry_run: bool = False) -> int:'), indexText);
    assert.ok(indexText.includes('  L1: export type StageProps = { timeline, fps, hideOverlays }'), indexText);
    assert.ok(indexText.includes('  L7: export function resolveFrame(frame: number, fps: number): number {'), indexText);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('setup avoids CamelCase brand false positives in skill matching, writes Repo Root header, and diff refreshes repo-index + emits changed headings', () => {
  const repo = initTempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'plan-ops-scratch-'));

  try {
    mkdirSync(join(repo, '.agents', 'skills', 'publishing-episodes'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'plans'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'specs'), { recursive: true });

    writeFileSync(
      join(repo, 'AGENTS.md'),
      '- Publishing skill: `.agents/skills/publishing-episodes/SKILL.md`, `scripts/publish_ops.py`, and `channels_config.json` (YouTube/Facebook/TikTok).\n',
      'utf8',
    );
    writeFileSync(
      join(repo, '.agents', 'skills', 'publishing-episodes', 'SKILL.md'),
      [
        '---',
        'name: publishing-episodes',
        'description: Use when publishing or scheduling episodes across YouTube, Facebook, and TikTok.',
        '---',
        '# Publishing',
        '',
      ].join('\n'),
      'utf8',
    );
    writeFileSync(join(repo, 'src', 'a.ts'), 'export const A = 1;\n', 'utf8');
    writeFileSync(join(repo, 'src', 'b.ts'), 'export function addedHelper(x: string): string { return x; }\n', 'utf8');
    writeFileSync(
      join(repo, 'docs', 'superpowers', 'specs', 'demo-spec.md'),
      '# Spec\n\n## 1. Contract\nYouTube and TikTok format specs.\n',
      'utf8',
    );

    const planRel = 'docs/superpowers/plans/demo-plan.md';
    writeFileSync(
      join(repo, planRel),
      [
        '# Demo Plan',
        '',
        '**Spec:** `docs/superpowers/specs/demo-spec.md`',
        '',
        '### Task 1: Build assets',
        '- Prepare YouTube and TikTok metadata for `src/a.ts`.',
        '',
      ].join('\n'),
      'utf8',
    );

    const setupRes = runOps(['setup', planRel, scratch], repo);
    assert.equal(setupRes.status, 0, setupRes.stderr);
    const setupKv = parseKv(setupRes.stdout);

    // Brand-only CamelCase tokens (YouTube, TikTok) must NOT trigger a skill that declares concrete script/config files with 0 hits.
    assert.deepEqual(setupKv.REPO_RULES_REFERENCED.split(','), ['AGENTS.md']);
    assert.deepEqual(setupKv.REPO_RULES_OTHER.split(','), ['.agents/skills/publishing-episodes/SKILL.md']);

    const indexBefore = readFileSync(join(scratch, 'repo-index.txt'), 'utf8');
    assert.ok(indexBefore.startsWith('# Repo Root: '), indexBefore);
    assert.ok(!indexBefore.includes('src/b.ts'), indexBefore);

    // Simulate fixer adding a new Task 2 referencing src/b.ts and shifting line numbers.
    writeFileSync(
      join(repo, planRel),
      [
        '# Demo Plan',
        '',
        '**Spec:** `docs/superpowers/specs/demo-spec.md`',
        '',
        '## Added Overview',
        '- Extra context line.',
        '',
        '### Task 1: Build assets',
        '- Prepare YouTube and TikTok metadata for `src/a.ts`.',
        '',
        '### Task 2: Wire helper',
        '- Call `addedHelper` in `src/b.ts`.',
        '',
      ].join('\n'),
      'utf8',
    );

    const diffRes = runOps(['diff', planRel, scratch, '--iter', '1'], repo);
    assert.equal(diffRes.status, 0, diffRes.stderr);
    const diffKv = parseKv(diffRes.stdout);

    assert.equal(diffKv.REPO_INDEX_REFRESHED, 'true');
    assert.equal(diffKv.DIFF_COMPACT_FOR_FRESH_RESET, 'true');
    assert.ok(diffKv.DIFF_CHANGED_HEADINGS.includes('Added Overview'), diffKv.DIFF_CHANGED_HEADINGS);
    assert.ok(diffKv.DIFF_CHANGED_HEADINGS.includes('Task 2: Wire helper'), diffKv.DIFF_CHANGED_HEADINGS);

    const indexAfter = readFileSync(join(scratch, 'repo-index.txt'), 'utf8');
    assert.ok(indexAfter.includes('true | 1 | 61 | src/b.ts'), indexAfter);
    assert.ok(indexAfter.includes('L8: ### Task 1: Build assets'), indexAfter);
    assert.ok(indexAfter.includes('L11: ### Task 2: Wire helper'), indexAfter);
    assert.ok(indexAfter.includes('## Spec Line Map (docs/superpowers/specs/demo-spec.md)'), indexAfter);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

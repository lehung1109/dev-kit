import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SDD_OPS = join(ROOT, 'skills', 'swarm-sdd', 'scripts', 'sdd-ops.mjs');

function runOps(args, cwd) {
  return spawnSync(process.execPath, [SDD_OPS, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function initTempRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'sdd-ops-test-'));
  execFileSync('git', ['init', '-b', 'feature/test-sdd'], { cwd: dir });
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

    if (eq > 0) {
      map[line.slice(0, eq)] = line.slice(eq + 1);
    }
  }

  return map;
}

test('setup extracts all tasks, handles code fences, subtasks, phase headings, and closing footer', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs', 'plans'), { recursive: true });
    const planPath = join(repo, 'docs', 'plans', '2026-12-21-sample.md');
    writeFileSync(
      planPath,
      [
        '# Sample Plan',
        '',
        '> **For agentic workers:** Use SDD.',
        '> Do not skip review.',
        '',
        '## Global Constraints',
        '- Keep tests green.',
        '',
        '---',
        '',
        '## Phase 1: Core',
        'Phase intro text not repeated in brief preamble.',
        '',
        '### Task 1: First task',
        'Body of task 1.',
        '```markdown',
        '### Task 99: Fake fenced task',
        '```',
        '#### Task 1a: Subtask stays inside Task 1',
        'Subtask details.',
        '',
        '### Task 2: Second task',
        'Body of task 2.',
        '',
        '### Final Verification',
        'Run smoke test.',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', 'docs/plans/2026-12-21-sample.md'], repo);
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);

    assert.equal(kv.BRANCH, 'feature/test-sdd');
    assert.equal(kv.IS_WORKTREE, 'false');
    assert.equal(kv.TASKS, '1,2');
    assert.equal(kv.TASK_COUNT, '2');
    assert.ok(Number(kv.PLAN_LINES) > 20);
    assert.ok(Number(kv.PLAN_BYTES) > 200);
    assert.match(kv.BRIEF_1, /\(\d+ lines, \d+ bytes\)$/);
    assert.equal(kv.PROGRESS_EXISTS, 'false');
    assert.equal(kv.CONVENTIONS_EXISTS, 'false');
    assert.equal(kv.CLOSING_HEADING, '### Final Verification');
    assert.match(res.stderr, /Task 2 is the plan's last task/);

    const ws = kv.WORKSPACE;
    assert.equal(existsSync(join(ws, 'plan-path')), true);
    assert.equal(readFileSync(join(ws, 'plan-path'), 'utf8').trim(), 'docs/plans/2026-12-21-sample.md');

    const brief1 = readFileSync(join(ws, 'task-1-brief.md'), 'utf8');
    assert.ok(brief1.includes('## Global Constraints'));
    assert.ok(!brief1.includes('For agentic workers'));
    assert.ok(!brief1.includes('Phase intro text'));
    assert.ok(brief1.includes('### Task 1: First task'));
    assert.ok(brief1.includes('### Task 99: Fake fenced task'));
    assert.ok(brief1.includes('#### Task 1a: Subtask stays inside Task 1'));
    assert.ok(!brief1.includes('### Task 2: Second task'));

    const brief2 = readFileSync(join(ws, 'task-2-brief.md'), 'utf8');
    assert.ok(brief2.includes('### Task 2: Second task'));
    assert.ok(!brief2.includes('### Final Verification'));
    assert.ok(!brief2.includes('Run smoke test.'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('review-package resolves HEAD, validates range, and cleanup removes only owning workspace', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs', 'alpha'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'beta'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'alpha', 'plan.md'), '# Alpha\n\n### Task 1: A\nDo A.\n', 'utf8');
    writeFileSync(join(repo, 'docs', 'beta', 'plan.md'), '# Beta\n\n### Task 1: B\nDo B.\n', 'utf8');

    const setupA = parseKv(runOps(['setup', 'docs/alpha/plan.md'], repo).stdout);
    const setupB = parseKv(runOps(['setup', 'docs/beta/plan.md'], repo).stdout);
    assert.notEqual(setupA.WORKSPACE, setupB.WORKSPACE);
    assert.ok(setupB.WORKSPACE.endsWith('/plan-beta'));

    const baseSha = setupA.HEAD;

    // Empty range must fail with exit code 3.
    const emptyRes = runOps(['review-package', 'docs/alpha/plan.md', baseSha, 'HEAD'], repo);
    assert.equal(emptyRes.status, 3);

    // Commit a change and generate review package.
    writeFileSync(join(repo, 'README.md'), '# Temp Repo\nUpdated.\n', 'utf8');
    execFileSync('git', ['add', 'README.md'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'feat: update readme'], { cwd: repo });

    const pkgRes = runOps(['review-package', 'docs/alpha/plan.md', baseSha, 'HEAD'], repo);
    assert.equal(pkgRes.status, 0, pkgRes.stderr);
    const pkgKv = parseKv(pkgRes.stdout);
    assert.equal(pkgKv.COMMITS, '1');
    assert.equal(pkgKv.BASE, baseSha);
    assert.notEqual(pkgKv.HEAD, baseSha);
    assert.ok(Number(pkgKv.LINES) > 5);
    assert.ok(Number(pkgKv.BYTES) > 50);
    assert.ok(existsSync(pkgKv.DIFF_PATH));

    const diffBody = readFileSync(pkgKv.DIFF_PATH, 'utf8');
    assert.equal(Number(pkgKv.LINES), diffBody.trimEnd().split('\n').length);
    assert.ok(diffBody.includes('## Commits'));
    assert.ok(diffBody.includes('feat: update readme'));
    assert.ok(diffBody.includes('2|+Updated.'));
    assert.ok(pkgKv.DIFF_CHUNKS.length > 0);
    assert.match(pkgKv.COMMIT_LIST, /^[0-9a-f]+ feat: update readme$/);

    // Cleanup removes Alpha workspace without touching Beta workspace.
    const cleanRes = runOps(['cleanup', 'docs/alpha/plan.md'], repo);
    assert.equal(cleanRes.status, 0, cleanRes.stderr);
    const cleanKv = parseKv(cleanRes.stdout);
    assert.equal(cleanKv.REMOVED, 'true');
    assert.equal(cleanKv.IS_WORKTREE, 'false');
    assert.equal(existsSync(setupA.WORKSPACE), false);
    assert.equal(existsSync(setupB.WORKSPACE), true);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('unclosed code fence hiding a Task heading fails with exit code 4', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    writeFileSync(
      join(repo, 'docs', 'broken.md'),
      ['# Broken', '', '### Task 1: One', '```ts', 'const x = 1;', '### Task 2: Hidden', ''].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', 'docs/broken.md'], repo);
    assert.equal(res.status, 4);
    assert.match(res.stderr, /never closes/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('setup detects CONFIG_FILES, IS_WORKTREE, and exact FILE_LINES including blank lines', () => {
  const repo = initTempRepo();
  const wtDir = mkdtempSync(join(tmpdir(), 'sdd-ops-wt-'));
  rmSync(wtDir, { recursive: true, force: true });

  try {
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, '.agents', 'rules'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'plans'), { recursive: true });

    writeFileSync(join(repo, 'package.json'), '{"name":"demo"}\n', 'utf8');
    writeFileSync(join(repo, 'eslint.config.mjs'), 'export default [];\n', 'utf8');
    writeFileSync(join(repo, '.agents', 'rules', 'local.md'), '# Local rule\n', 'utf8');
    // 7 lines total including 3 blank lines (PowerShell Measure-Object -Line would miscount this as 4).
    writeFileSync(join(repo, 'src', 'app.ts'), 'const a = 1;\n\nconst b = 2;\n\n\nconst c = 3;\nexport { a, b, c };\n', 'utf8');

    const planPath = join(repo, 'docs', 'plans', '2026-12-21-lines.md');
    writeFileSync(
      planPath,
      [
        '# Plan',
        '',
        '### Task 1: Edit app',
        '- Modify: `src/app.ts:1-5`',
        '- Also inspect `README.md` and missing `src/new-file.ts`.',
        '```ts',
        '// Fenced backtick `package.json` should be ignored here',
        '```',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', 'docs/plans/2026-12-21-lines.md'], repo);
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);

    assert.equal(kv.IS_WORKTREE, 'false');
    assert.deepEqual(kv.CONFIG_FILES.split(','), [
      '.agents/rules/local.md',
      'eslint.config.mjs',
      'package.json',
    ]);
    assert.deepEqual(kv.FILE_LINES.split(','), ['src/app.ts:7', 'README.md:1']);

    // Verify worktree detection inside a real linked git worktree.
    execFileSync('git', ['worktree', 'add', '-b', 'wt-branch', wtDir], { cwd: repo });
    mkdirSync(join(wtDir, 'docs', 'plans'), { recursive: true });
    writeFileSync(join(wtDir, 'docs', 'plans', 'wt-plan.md'), '# WT\n\n### Task 1: X\nDo X.\n', 'utf8');

    const wtRes = runOps(['setup', 'docs/plans/wt-plan.md'], wtDir);
    assert.equal(wtRes.status, 0, wtRes.stderr);
    const wtKv = parseKv(wtRes.stdout);
    assert.equal(wtKv.IS_WORKTREE, 'true');
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', wtDir], { cwd: repo });
    rmSync(wtDir, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('setup skips binary files in FILE_LINES, lists DIRTY_FILES, computes UTF-8 byte-safe chunks, and indexes linked spec sections', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs', 'specs'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'plans'), { recursive: true });
    mkdirSync(join(repo, 'assets'), { recursive: true });

    // Binary PNG with embedded newlines and NUL bytes must be excluded from FILE_LINES.
    writeFileSync(join(repo, 'assets', 'thumb.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x0a, 0x0a]));

    const specLines = [
      '# Feature Design Spec',
      '',
      '## 1. Overview',
      'Overview text.',
      '',
      '## 2. Geometry & Palette',
      'Exact tokens here.',
      '### 2.1 Colors',
      'Sunlit travertine.',
      '',
      '## 3. Verification',
      'Verify everything.',
      '',
    ];
    writeFileSync(join(repo, 'docs', 'specs', '2026-12-21-feature-design.md'), specLines.join('\n'), 'utf8');

    // Create a multi-byte Vietnamese UTF-8 plan > 45 KB (< 800 lines) so PLAN_CHUNKS must split by bytes, not just 800 lines.
    const denseUtf8Line = 'Nội dung kế hoạch chi tiết bằng tiếng Việt có dấu để kiểm tra giới hạn byte UTF-8. ';
    const planBody = [
      '# Plan',
      '',
      '- **Design Spec:** `docs/specs/2026-12-21-feature-design.md`',
      '- **Asset:** `assets/thumb.png`',
      '',
      '### Task 1: Heavy UTF-8 task',
      ...Array.from({ length: 420 }, (_, i) => `- Dòng ${i + 1}: ${denseUtf8Line}`),
      '',
    ].join('\n');
    const planPath = join(repo, 'docs', 'plans', '2026-12-21-utf8.md');
    writeFileSync(planPath, planBody, 'utf8');
    execFileSync('git', ['add', 'docs/plans/2026-12-21-utf8.md'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'docs: add plan'], { cwd: repo });
    // Leave a local edit on the tracked plan file (alongside untracked assets/ and docs/specs/) to test DIRTY_FILES.
    const updatedPlan = `${planBody}<!-- local edit -->\n`;
    writeFileSync(planPath, updatedPlan, 'utf8');

    const res = runOps(['setup', 'docs/plans/2026-12-21-utf8.md'], repo);
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);

    // Binary file excluded from FILE_LINES; spec file included.
    assert.ok(!kv.FILE_LINES.includes('thumb.png'), `Expected binary file excluded, got: ${kv.FILE_LINES}`);
    assert.ok(kv.FILE_LINES.includes('docs/specs/2026-12-21-feature-design.md:12'));

    // DIRTY_FILES lists modified tracked plan and untracked paths when DIRTY_COUNT > 0.
    assert.ok(Number(kv.DIRTY_COUNT) >= 2);
    assert.ok(kv.DIRTY_FILES.includes('docs/plans/2026-12-21-utf8.md'));

    // PLAN_CHUNKS splits into multiple byte-safe chunks (< 40960 bytes each).
    const chunks = kv.PLAN_CHUNKS.split(',');
    assert.ok(chunks.length >= 2, `Expected >=2 byte-safe chunks, got: ${kv.PLAN_CHUNKS}`);
    const planAllLines = updatedPlan.trimEnd().split('\n');
    let prevEnd = 0;

    for (const chunk of chunks) {
      const [s, e] = chunk.split('-').map(Number);
      assert.equal(s, prevEnd + 1);
      assert.ok(e >= s);
      const sliceBytes = Buffer.byteLength(planAllLines.slice(s - 1, e).join('\n') + '\n', 'utf8');
      assert.ok(sliceBytes <= 40960, `Chunk ${chunk} exceeded 40960 bytes: ${sliceBytes}`);
      prevEnd = e;
    }

    assert.equal(prevEnd, Number(kv.PLAN_LINES));
    assert.ok(kv.BRIEF_1_CHUNKS && kv.BRIEF_1_CHUNKS.split(',').length >= 2);

    // Linked spec metadata and section line ranges.
    assert.equal(kv.SPEC_PATH, 'docs/specs/2026-12-21-feature-design.md');
    assert.equal(kv.SPEC_LINES, '12');
    assert.ok(Number(kv.SPEC_BYTES) > 100);
    assert.equal(kv.SPEC_CHUNKS, '1-12');
    assert.equal(
      kv.SPEC_SECTIONS,
      '1. Overview:3-5|2. Geometry & Palette:6-10|2.1 Colors:8-10|3. Verification:11-12',
    );
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('review-package supports --allow-empty and annotates multi-hunk diffs with exact target line numbers and UTF-8 DIFF_CHUNKS', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'plan.md'), '# Plan\n\n### Task 1: Work\nDo work.\n', 'utf8');
    const setupKv = parseKv(runOps(['setup', 'docs/plan.md'], repo).stdout);
    const baseSha = setupKv.HEAD;

    // --allow-empty returns exit 0 with COMMITS=0 and DIFF_PATH=NONE instead of failing.
    const emptyAllowed = runOps(['review-package', '--allow-empty', 'docs/plan.md', baseSha, 'HEAD'], repo);
    assert.equal(emptyAllowed.status, 0, emptyAllowed.stderr);
    const emptyKv = parseKv(emptyAllowed.stdout);
    assert.equal(emptyKv.COMMITS, '0');
    assert.equal(emptyKv.DIFF_PATH, 'NONE');
    assert.equal(emptyKv.HEAD, baseSha);

    // Add a multi-line file with Vietnamese UTF-8 > 45 KB to verify exact line numbering and DIFF_CHUNKS.
    const utf8Filler = 'Kiểm thử nội dung UTF-8 dài để đảm bảo chunking theo byte luôn an toàn tuyệt đối.';
    const sourceLines = [
      'line-1',
      'line-2-old',
      'line-3',
      ...Array.from({ length: 420 }, (_, i) => `row-${i + 4}: ${utf8Filler}`),
    ];
    writeFileSync(join(repo, 'data.txt'), sourceLines.join('\n') + '\n', 'utf8');
    execFileSync('git', ['add', 'data.txt'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'feat: add data'], { cwd: repo });

    sourceLines[1] = 'line-2-new';
    writeFileSync(join(repo, 'data.txt'), sourceLines.join('\n') + '\n', 'utf8');
    execFileSync('git', ['add', 'data.txt'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'fix: update line 2'], { cwd: repo });

    const pkgRes = runOps(['review-package', 'docs/plan.md', baseSha, 'HEAD'], repo);
    assert.equal(pkgRes.status, 0, pkgRes.stderr);
    const pkgKv = parseKv(pkgRes.stdout);

    assert.equal(pkgKv.COMMITS, '2');
    assert.ok(pkgKv.COMMIT_LIST.includes('fix: update line 2'));
    assert.ok(pkgKv.COMMIT_LIST.includes('feat: add data'));

    const diffBody = readFileSync(pkgKv.DIFF_PATH, 'utf8');
    assert.ok(diffBody.includes('1|+line-1'));
    assert.ok(diffBody.includes('2|+line-2-new'));
    assert.ok(diffBody.includes('423|+row-423:'));

    const diffChunks = pkgKv.DIFF_CHUNKS.split(',');
    assert.ok(diffChunks.length >= 2, `Expected >=2 diff chunks, got: ${pkgKv.DIFF_CHUNKS}`);
    const diffLines = diffBody.trimEnd().split('\n');
    let prevEnd = 0;

    for (const chunk of diffChunks) {
      const [s, e] = chunk.split('-').map(Number);
      assert.equal(s, prevEnd + 1);
      const sliceBytes = Buffer.byteLength(diffLines.slice(s - 1, e).join('\n') + '\n', 'utf8');
      assert.ok(sliceBytes <= 40960, `Diff chunk ${chunk} exceeded 40960 bytes: ${sliceBytes}`);
      prevEnd = e;
    }

    assert.equal(prevEnd, Number(pkgKv.LINES));

    // Also verify modification hunk preserves context, removed (-|-), and added (N|+) markers.
    const prevCommit = execFileSync('git', ['rev-parse', 'HEAD~1'], { cwd: repo, encoding: 'utf8' }).trim();
    const modRes = runOps(['review-package', 'docs/plan.md', prevCommit, 'HEAD'], repo);
    assert.equal(modRes.status, 0, modRes.stderr);
    const modKv = parseKv(modRes.stdout);
    const modBody = readFileSync(modKv.DIFF_PATH, 'utf8');
    assert.ok(modBody.includes('1| line-1'));
    assert.ok(modBody.includes('-|-line-2-old'));
    assert.ok(modBody.includes('2|+line-2-new'));
    assert.ok(modBody.includes('3| line-3'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('setup resolves relative ../specs links safely, ignores non-spec md fallback, and detects nested-dir CONFIG_FILES', () => {
  const repo = initTempRepo();
  const outsideDir = mkdtempSync(join(tmpdir(), 'sdd-ops-outside-'));

  try {
    mkdirSync(join(repo, 'docs', 'superpowers', 'specs'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'plans'), { recursive: true });
    mkdirSync(join(repo, 'publishing', 'ep1'), { recursive: true });
    mkdirSync(join(repo, 'video_studio', 'src'), { recursive: true });

    writeFileSync(join(outsideDir, 'escape-spec.md'), '# Escape\n## Secret\nNope.\n', 'utf8');
    writeFileSync(
      join(repo, 'docs', 'superpowers', 'specs', '2026-12-22-demo-design.md'),
      ['# Demo Spec', '', '## 1. Contract', 'Details.', ''].join('\n'),
      'utf8',
    );
    writeFileSync(join(repo, 'publishing', 'ep1', 'PUBLISH_GUIDE.md'), '# Publish Guide\n## 1. YouTube\nCopy.\n', 'utf8');
    writeFileSync(join(repo, 'AGENTS.md'), '# Root rules\n', 'utf8');
    writeFileSync(join(repo, 'video_studio', 'package.json'), '{"name":"video-studio"}\n', 'utf8');
    writeFileSync(join(repo, 'video_studio', 'tsconfig.json'), '{"compilerOptions":{}}\n', 'utf8');
    writeFileSync(join(repo, 'video_studio', 'src', 'index.ts'), 'export const ok = true;\n', 'utf8');

    // Case 1: relative ../specs link + nested app dir + non-spec markdown table entry.
    const planRel = 'docs/superpowers/plans/2026-12-22-demo.md';
    writeFileSync(
      join(repo, planRel),
      [
        '# Demo Plan',
        '',
        '**Spec:** [docs/superpowers/specs/2026-12-22-demo-design.md](../specs/2026-12-22-demo-design.md)',
        '',
        '| File | Action |',
        '| --- | --- |',
        '| `publishing/ep1/PUBLISH_GUIDE.md` | Regenerate |',
        '| `video_studio/src/index.ts` | Modify |',
        '',
        '### Task 1: Update video studio',
        'Edit `video_studio/src/index.ts`.',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', planRel], repo);
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);

    assert.equal(kv.SPEC_PATH, 'docs/superpowers/specs/2026-12-22-demo-design.md');
    assert.equal(kv.SPEC_LINES, '4');
    assert.equal(kv.SPEC_SECTIONS, '1. Contract:3-4');
    assert.deepEqual(kv.CONFIG_FILES.split(','), [
      'AGENTS.md',
      'video_studio/package.json',
      'video_studio/tsconfig.json',
    ]);

    // Case 2: plan with NO spec link (only PUBLISH_GUIDE.md + path traversal escape attempt) must NOT emit SPEC_PATH.
    const noSpecPlan = 'docs/superpowers/plans/2026-12-22-no-spec.md';
    writeFileSync(
      join(repo, noSpecPlan),
      [
        '# No Spec Plan',
        '',
        'See [outside](../../../../escape-spec.md) and `publishing/ep1/PUBLISH_GUIDE.md`.',
        '',
        '### Task 1: Update guide',
        'Regenerate `publishing/ep1/PUBLISH_GUIDE.md`.',
        '',
      ].join('\n'),
      'utf8',
    );

    const noSpecRes = runOps(['setup', noSpecPlan], repo);
    assert.equal(noSpecRes.status, 0, noSpecRes.stderr);
    const noSpecKv = parseKv(noSpecRes.stdout);
    assert.equal(noSpecKv.SPEC_PATH, undefined);
  } finally {
    rmSync(outsideDir, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('review-package emits exact TOUCHED_FILE_LINES for modified and newly created text files', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'plan.md'), '# Plan\n\n### Task 1: Create module\nCreate `src/mod.ts`.\n', 'utf8');
    const setupKv = parseKv(runOps(['setup', 'docs/plan.md'], repo).stdout);
    const baseSha = setupKv.HEAD;

    // --allow-empty emits empty TOUCHED_FILE_LINES.
    const emptyKv = parseKv(runOps(['review-package', '--allow-empty', 'docs/plan.md', baseSha, 'HEAD'], repo).stdout);
    assert.equal(emptyKv.TOUCHED_FILE_LINES, '');

    // Add a new text file (5 lines including blank line) + binary file (must be excluded).
    writeFileSync(join(repo, 'src', 'mod.ts'), 'export const a = 1;\n\nexport const b = 2;\n\nexport const c = a + b;\n', 'utf8');
    writeFileSync(join(repo, 'src', 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x0a]));
    execFileSync('git', ['add', 'src/mod.ts', 'src/icon.png'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'feat: add mod and icon'], { cwd: repo });

    const pkgRes = runOps(['review-package', 'docs/plan.md', baseSha, 'HEAD'], repo);
    assert.equal(pkgRes.status, 0, pkgRes.stderr);
    const pkgKv = parseKv(pkgRes.stdout);
    assert.equal(pkgKv.TOUCHED_FILE_LINES, 'src/mod.ts:5');
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('review-package uses adaptive -U5/-U3 context and honors --context override', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'plan.md'), '# Plan\n\n### Task 1: Context test\nEdit `src/big.txt`.\n', 'utf8');

    // Create a 500-line file so we can test both small (<=400 changed lines) and large (>400 changed lines) diffs.
    const lines = Array.from({ length: 500 }, (_, i) => `row-${i + 1}`);
    writeFileSync(join(repo, 'src', 'big.txt'), lines.join('\n') + '\n', 'utf8');
    execFileSync('git', ['add', 'src/big.txt'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'chore: add big file'], { cwd: repo });

    const setupKv = parseKv(runOps(['setup', 'docs/plan.md'], repo).stdout);
    const baseSha = setupKv.HEAD;

    // 1. Small diff (1 changed line in the middle) -> adaptive -U5 (shows 5 context lines above/below).
    lines[19] = 'row-20-updated';
    writeFileSync(join(repo, 'src', 'big.txt'), lines.join('\n') + '\n', 'utf8');
    execFileSync('git', ['add', 'src/big.txt'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'fix: tweak row 20'], { cwd: repo });

    const smallRes = runOps(['review-package', 'docs/plan.md', baseSha, 'HEAD'], repo);
    assert.equal(smallRes.status, 0, smallRes.stderr);
    const smallKv = parseKv(smallRes.stdout);
    assert.equal(smallKv.CONTEXT_LINES, '5');
    const smallBody = readFileSync(smallKv.DIFF_PATH, 'utf8');
    assert.ok(smallBody.includes('15| row-15'));
    assert.ok(!smallBody.includes('14| row-14'));
    assert.ok(smallBody.includes('25| row-25'));
    assert.ok(!smallBody.includes('26| row-26'));

    // 2. Explicit --context 1 override.
    const overrideRes = runOps(['review-package', '--context', '1', 'docs/plan.md', baseSha, 'HEAD'], repo);
    assert.equal(overrideRes.status, 0, overrideRes.stderr);
    const overrideKv = parseKv(overrideRes.stdout);
    assert.equal(overrideKv.CONTEXT_LINES, '1');
    const overrideBody = readFileSync(overrideKv.DIFF_PATH, 'utf8');
    assert.ok(overrideBody.includes('19| row-19'));
    assert.ok(!overrideBody.includes('18| row-18'));
    assert.ok(overrideBody.includes('21| row-21'));
    assert.ok(!overrideBody.includes('22| row-22'));

    // 3. Large diff (>400 changed lines) -> adaptive -U3.
    const largeBase = overrideKv.HEAD;
    const bulkLines = Array.from({ length: 450 }, (_, i) => `bulk-${i + 1}`);
    writeFileSync(join(repo, 'src', 'bulk.txt'), bulkLines.join('\n') + '\n', 'utf8');
    lines[299] = 'row-300-updated';
    writeFileSync(join(repo, 'src', 'big.txt'), lines.join('\n') + '\n', 'utf8');
    execFileSync('git', ['add', 'src/bulk.txt', 'src/big.txt'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'feat: add bulk file and tweak row 300'], { cwd: repo });

    const largeRes = runOps(['review-package', 'docs/plan.md', largeBase, 'HEAD'], repo);
    assert.equal(largeRes.status, 0, largeRes.stderr);
    const largeKv = parseKv(largeRes.stdout);
    assert.equal(largeKv.CONTEXT_LINES, '3');
    const largeBody = readFileSync(largeKv.DIFF_PATH, 'utf8');
    assert.ok(largeBody.includes('297| row-297'));
    assert.ok(!largeBody.includes('296| row-296'));
    assert.ok(largeBody.includes('303| row-303'));
    assert.ok(!largeBody.includes('304| row-304'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('commit-package stages only scoped paths, commits, builds review-package in one call, and rejects broad pathspecs', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'plan.md'), '# Plan\n\n### Task 1: Scoped commit\nCreate `src/scoped.ts`.\n', 'utf8');
    const setupKv = parseKv(runOps(['setup', 'docs/plan.md'], repo).stdout);
    const baseSha = setupKv.HEAD;

    writeFileSync(join(repo, 'src', 'scoped.ts'), 'export const scoped = true;\n', 'utf8');
    writeFileSync(join(repo, 'src', 'untracked.ts'), 'export const untouched = true;\n', 'utf8');

    // Reject missing message or broad pathspec '.'.
    const badBroad = runOps(['commit-package', 'docs/plan.md', baseSha, '-m', 'bad', '--', '.'], repo);
    assert.equal(badBroad.status, 2);
    assert.match(badBroad.stderr, /broad or invalid pathspec/);

    const badNoMsg = runOps(['commit-package', 'docs/plan.md', baseSha, '--', 'src/scoped.ts'], repo);
    assert.equal(badNoMsg.status, 2);

    // Valid single-call commit + review-package leaves src/untracked.ts unstaged.
    const okRes = runOps(
      ['commit-package', 'docs/plan.md', baseSha, '-m', 'feat: add scoped module', '--', 'src/scoped.ts'],
      repo,
    );
    assert.equal(okRes.status, 0, okRes.stderr);
    const kv = parseKv(okRes.stdout);
    assert.equal(kv.COMMITS, '1');
    assert.equal(kv.BASE, baseSha);
    assert.notEqual(kv.HEAD, baseSha);
    assert.equal(kv.CONTEXT_LINES, '5');
    assert.equal(kv.TOUCHED_FILE_LINES, 'src/scoped.ts:1');
    assert.match(kv.COMMIT_LIST, /^[0-9a-f]+ feat: add scoped module$/);
    assert.ok(existsSync(kv.DIFF_PATH));

    const diffBody = readFileSync(kv.DIFF_PATH, 'utf8');
    assert.ok(diffBody.includes('1|+export const scoped = true;'));
    assert.ok(!diffBody.includes('untracked.ts'));

    const statusOut = execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' });
    assert.ok(statusOut.includes('src/untracked.ts'));
    assert.ok(!statusOut.includes('src/scoped.ts'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('setup resolves in-repo file:/// spec links and rejects external file:/// spec links', () => {
  const repo = initTempRepo();
  const outsideDir = mkdtempSync(join(tmpdir(), 'sdd-ops-uri-outside-'));

  try {
    mkdirSync(join(repo, 'docs', 'superpowers', 'specs'), { recursive: true });
    mkdirSync(join(repo, 'docs', 'superpowers', 'plans'), { recursive: true });

    const insideSpec = join(repo, 'docs', 'superpowers', 'specs', '2026-12-22-uri-design.md');
    writeFileSync(
      insideSpec,
      ['# URI Spec', '', '## 1. Architecture', 'Details.', '', '## 2. Verification', 'Checks.', ''].join('\n'),
      'utf8',
    );
    const outsideSpec = join(outsideDir, 'external-design.md');
    writeFileSync(outsideSpec, '# External\n## Secret\nNope.\n', 'utf8');

    const toFileUri = (absPath) => {
      const posix = absPath.replaceAll('\\', '/');
      return posix.startsWith('/') ? `file://${posix}` : `file:///${posix}`;
    };

    const planRel = 'docs/superpowers/plans/2026-12-22-uri-plan.md';
    writeFileSync(
      join(repo, planRel),
      [
        '# URI Plan',
        '',
        `**Spec:** [2026-12-22-uri-design.md](${toFileUri(insideSpec)})`,
        '',
        '### Task 1: Execute',
        'Do work.',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', planRel], repo);
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);
    assert.equal(kv.SPEC_PATH, 'docs/superpowers/specs/2026-12-22-uri-design.md');
    assert.equal(kv.SPEC_LINES, '7');
    assert.equal(kv.SPEC_CHUNKS, '1-7');
    assert.equal(kv.SPEC_SECTIONS, '1. Architecture:3-5|2. Verification:6-7');

    // External file:/// URI outside repo root must be rejected (no SPEC_PATH).
    const extPlanRel = 'docs/superpowers/plans/2026-12-22-ext-uri.md';
    writeFileSync(
      join(repo, extPlanRel),
      [
        '# External URI Plan',
        '',
        `**Spec:** [external-design.md](${toFileUri(outsideSpec)})`,
        '',
        '### Task 1: Execute',
        'Do work.',
        '',
      ].join('\n'),
      'utf8',
    );

    const extRes = runOps(['setup', extPlanRel], repo);
    assert.equal(extRes.status, 0, extRes.stderr);
    const extKv = parseKv(extRes.stdout);
    assert.equal(extKv.SPEC_PATH, undefined);
  } finally {
    rmSync(outsideDir, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('review-package emits Diff Index with exact file line ranges and generated/data tags', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, 'publishing', 'ep1', 'subtitles'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'plan.md'), '# Plan\n\n### Task 1: Multi-file\nWork.\n', 'utf8');
    const setupKv = parseKv(runOps(['setup', 'docs/plan.md'], repo).stdout);
    const baseSha = setupKv.HEAD;

    writeFileSync(join(repo, 'src', 'core.ts'), 'export const x = 1;\nexport const y = 2;\n', 'utf8');
    writeFileSync(join(repo, 'publishing', 'ep1', 'PUBLISH_GUIDE.md'), '# Guide\nLine 2\n', 'utf8');
    writeFileSync(join(repo, 'publishing', 'ep1', 'subtitles', 'ep1.srt'), '1\n00:00:00,000 --> 00:00:01,000\nHi\n', 'utf8');
    execFileSync('git', ['add', 'src/core.ts', 'publishing/ep1/PUBLISH_GUIDE.md', 'publishing/ep1/subtitles/ep1.srt'], {
      cwd: repo,
    });
    execFileSync('git', ['commit', '-m', 'feat: add code and generated outputs'], { cwd: repo });

    const pkgRes = runOps(['review-package', 'docs/plan.md', baseSha, 'HEAD'], repo);
    assert.equal(pkgRes.status, 0, pkgRes.stderr);
    const pkgKv = parseKv(pkgRes.stdout);
    const diffLines = readFileSync(pkgKv.DIFF_PATH, 'utf8').trimEnd().split('\n');

    assert.equal(Number(pkgKv.LINES), diffLines.length);
    assert.ok(diffLines.includes('## Diff Index (file -> diff line range)'));

    const indexEntries = diffLines.filter((l) => l.startsWith('- `') && l.includes(': L'));
    assert.equal(indexEntries.length, 3);

    for (const entry of indexEntries) {
      const m = entry.match(/^- `([^`]+)` \(\+\d+\/-\d+\)( \[generated\/data\])?: L(\d+)-L(\d+)$/);
      assert.ok(m, `Unexpected index format: ${entry}`);
      const [, relFile, tag, startStr, endStr] = m;
      const start = Number(startStr);
      const end = Number(endStr);
      assert.ok(start >= 1 && end >= start && end <= diffLines.length);
      assert.ok(
        diffLines[start - 1].startsWith(`diff --git a/${relFile} b/${relFile}`),
        `Line ${start} did not match diff header for ${relFile}: ${diffLines[start - 1]}`,
      );

      if (relFile.endsWith('.srt') || relFile.endsWith('PUBLISH_GUIDE.md')) {
        assert.equal(tag, ' [generated/data]');
      } else {
        assert.equal(tag, undefined);
      }
    }
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('review-package --summarize-generated collapses large generated/data diffs while keeping code diffs verbatim and Diff Index exact', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, 'publishing', 'ep1', 'subtitles'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'plan.md'), '# Plan\n\n### Task 1: Build\nWork.\n', 'utf8');
    const setupKv = parseKv(runOps(['setup', 'docs/plan.md'], repo).stdout);
    const baseSha = setupKv.HEAD;

    const codeLines = Array.from({ length: 40 }, (_, i) => `export const v${i + 1} = ${i + 1};`);
    const srtLines = Array.from(
      { length: 40 },
      (_, i) => `${i + 1}\n00:00:${String(i).padStart(2, '0')},000 --> 00:00:${String(i + 1).padStart(2, '0')},000\nCue ${i + 1}\n`,
    );
    const guideLines = Array.from({ length: 60 }, (_, i) => `- Guide row ${i + 1}`);
    const tinySnap = 'snapshot line 1\nsnapshot line 2\n';

    writeFileSync(join(repo, 'src', 'core.ts'), codeLines.join('\n') + '\n', 'utf8');
    writeFileSync(join(repo, 'publishing', 'ep1', 'subtitles', 'ep1.srt'), srtLines.join('\n'), 'utf8');
    writeFileSync(join(repo, 'publishing', 'ep1', 'PUBLISH_GUIDE.md'), guideLines.join('\n') + '\n', 'utf8');
    writeFileSync(join(repo, 'src', 'tiny.snap'), tinySnap, 'utf8');

    execFileSync(
      'git',
      [
        'add',
        'src/core.ts',
        'publishing/ep1/subtitles/ep1.srt',
        'publishing/ep1/PUBLISH_GUIDE.md',
        'src/tiny.snap',
      ],
      { cwd: repo },
    );
    execFileSync('git', ['commit', '-m', 'feat: add code and bulk generated outputs'], { cwd: repo });

    const fullKv = parseKv(runOps(['review-package', 'docs/plan.md', baseSha, 'HEAD'], repo).stdout);
    const sumRes = runOps(
      ['review-package', '--summarize-generated', 'docs/plan.md', baseSha, 'HEAD'],
      repo,
    );
    assert.equal(sumRes.status, 0, sumRes.stderr);
    const sumKv = parseKv(sumRes.stdout);

    assert.equal(sumKv.SUMMARIZED_GENERATED_FILES, '2');
    assert.ok(Number(sumKv.LINES) < Number(fullKv.LINES) - 100);

    const diffBody = readFileSync(sumKv.DIFF_PATH, 'utf8');
    const diffLines = diffBody.trimEnd().split('\n');
    assert.equal(Number(sumKv.LINES), diffLines.length);

    // Code file remains 100% verbatim.
    assert.ok(diffBody.includes('1|+export const v1 = 1;'));
    assert.ok(diffBody.includes('40|+export const v40 = 40;'));

    // Large generated files are summarized with omission markers; tiny .snap stays verbatim.
    assert.ok(diffBody.includes('generated/data diff lines omitted; inspect publishing/ep1/subtitles/ep1.srt'));
    assert.ok(diffBody.includes('generated/data diff lines omitted; inspect publishing/ep1/PUBLISH_GUIDE.md'));
    assert.ok(diffBody.includes('2|+snapshot line 2'));

    // Diff Index keeps accurate original (+A/-R) stats and exact Lstart-Lend positions.
    const indexEntries = diffLines.filter((l) => l.startsWith('- `') && l.includes(': L'));
    assert.equal(indexEntries.length, 4);

    for (const entry of indexEntries) {
      const m = entry.match(
        /^- `([^`]+)` \(\+(\d+)\/-(\d+)\)( \[generated\/data(?:, summarized)?\])?: L(\d+)-L(\d+)$/,
      );
      assert.ok(m, `Unexpected index format: ${entry}`);
      const [, relFile, addedStr, , tag, startStr, endStr] = m;
      const start = Number(startStr);
      const end = Number(endStr);
      assert.ok(
        diffLines[start - 1].startsWith(`diff --git a/${relFile} b/${relFile}`),
        `Line ${start} mismatch for ${relFile}: ${diffLines[start - 1]}`,
      );
      assert.ok(end >= start && end <= diffLines.length);

      if (relFile === 'publishing/ep1/PUBLISH_GUIDE.md') {
        assert.equal(addedStr, '60');
        assert.equal(tag, ' [generated/data, summarized]');
      } else if (relFile === 'publishing/ep1/subtitles/ep1.srt') {
        assert.equal(addedStr, '159');
        assert.equal(tag, ' [generated/data, summarized]');
      } else if (relFile === 'src/tiny.snap') {
        assert.equal(tag, ' [generated/data]');
      } else {
        assert.equal(tag, undefined);
      }
    }
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('review-package --summarize-deleted collapses large deleted-only files while keeping modified code and small deletions verbatim', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'plan.md'), '# Plan\n\n### Task 1: Teardown\nWork.\n', 'utf8');

    const obsoleteLines = Array.from({ length: 65 }, (_, i) => `export const old${i + 1} = ${i + 1};`);
    writeFileSync(join(repo, 'src', 'obsolete.ts'), obsoleteLines.join('\n') + '\n', 'utf8');
    writeFileSync(join(repo, 'src', 'tiny-old.ts'), 'export const tiny = 1;\nexport const tiny2 = 2;\n', 'utf8');
    writeFileSync(join(repo, 'src', 'active.ts'), 'export const keep = 1;\n', 'utf8');
    execFileSync('git', ['add', 'src/obsolete.ts', 'src/tiny-old.ts', 'src/active.ts'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'chore: seed obsolete and active modules'], { cwd: repo });

    const setupKv = parseKv(runOps(['setup', 'docs/plan.md'], repo).stdout);
    const baseSha = setupKv.HEAD;

    rmSync(join(repo, 'src', 'obsolete.ts'));
    rmSync(join(repo, 'src', 'tiny-old.ts'));
    writeFileSync(join(repo, 'src', 'active.ts'), 'export const keep = 2;\nexport const added = 3;\n', 'utf8');
    execFileSync('git', ['add', '-A', 'src'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'refactor: remove obsolete modules and update active'], { cwd: repo });

    const fullKv = parseKv(runOps(['review-package', 'docs/plan.md', baseSha, 'HEAD'], repo).stdout);
    const sumRes = runOps(
      ['review-package', '--summarize-deleted', 'docs/plan.md', baseSha, 'HEAD'],
      repo,
    );
    assert.equal(sumRes.status, 0, sumRes.stderr);
    const sumKv = parseKv(sumRes.stdout);

    assert.equal(sumKv.SUMMARIZED_DELETED_FILES, '1');
    assert.ok(Number(sumKv.LINES) < Number(fullKv.LINES) - 40);

    const diffBody = readFileSync(sumKv.DIFF_PATH, 'utf8');
    const diffLines = diffBody.trimEnd().split('\n');
    assert.equal(Number(sumKv.LINES), diffLines.length);

    // Modified file and small deleted file remain verbatim.
    assert.ok(diffBody.includes('2|+export const added = 3;'));
    assert.ok(diffBody.includes('-|-export const tiny2 = 2;'));

    // Large deleted file is summarized with omission marker and exact Diff Index stats.
    assert.ok(diffBody.includes('deleted-file diff lines omitted; inspect prior commit via git show if needed'));

    const obsoleteEntry = diffLines.find((l) => l.startsWith('- `src/obsolete.ts` '));
    assert.ok(obsoleteEntry, 'Missing Diff Index entry for src/obsolete.ts');
    assert.match(obsoleteEntry, /^- `src\/obsolete\.ts` \(\+0\/-65\) \[deleted, summarized\]: L\d+-L\d+$/);

    const tinyEntry = diffLines.find((l) => l.startsWith('- `src/tiny-old.ts` '));
    assert.ok(tinyEntry, 'Missing Diff Index entry for src/tiny-old.ts');
    assert.match(tinyEntry, /^- `src\/tiny-old\.ts` \(\+0\/-2\): L\d+-L\d+$/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('setup preserves plan preamble when H1 title starts with Phase and extracts single-letter Task IDs (e.g., Task R)', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs', 'plans'), { recursive: true });
    const planPath = join(repo, 'docs', 'plans', '2026-12-23-phase2.md');
    writeFileSync(
      planPath,
      [
        '# Phase 2: Multi-Wave Upgrade Plan',
        '',
        '## Global Constraints',
        '- Always keep shared contract intact.',
        '',
        '## Consolidated Contract Map',
        '- Token A = `#112233`',
        '',
        '### Task 1: First wave task',
        'Do task 1.',
        '',
        '### Task 5A (Wave 2A — Parallel): Isolated unit',
        'Do task 5A.',
        '',
        '### Task R (Wave 2R — Serial): Registry wiring',
        'Wire shared registry.',
        '',
        '### Task A overview prose that is not a task ID',
        'Still part of Task R body.',
        '',
        '### Task 5B: Downstream unit',
        'Do task 5B.',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = runOps(['setup', 'docs/plans/2026-12-23-phase2.md'], repo);
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);

    assert.equal(kv.TASKS, '1,5A,R,5B');
    assert.equal(kv.TASK_COUNT, '4');

    const ws = kv.WORKSPACE;
    const brief5A = readFileSync(join(ws, 'task-5A-brief.md'), 'utf8');
    assert.ok(brief5A.includes('## Global Constraints'));
    assert.ok(brief5A.includes('## Consolidated Contract Map'));
    assert.ok(brief5A.includes('Token A = `#112233`'));
    assert.ok(brief5A.includes('### Task 5A (Wave 2A — Parallel): Isolated unit'));
    assert.ok(!brief5A.includes('### Task R (Wave 2R — Serial): Registry wiring'));

    const briefR = readFileSync(join(ws, 'task-R-brief.md'), 'utf8');
    assert.ok(briefR.includes('## Consolidated Contract Map'));
    assert.ok(briefR.includes('### Task R (Wave 2R — Serial): Registry wiring'));
    assert.ok(briefR.includes('Wire shared registry.'));
    assert.ok(briefR.includes('### Task A overview prose that is not a task ID'));
    assert.ok(!briefR.includes('### Task 5B: Downstream unit'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('commit-package forwards --summarize-deleted and --summarize-generated', () => {
  const repo = initTempRepo();

  try {
    mkdirSync(join(repo, 'docs'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, 'out'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'plan.md'), '# Plan\n\n### Task 1: Cleanup\nWork.\n', 'utf8');

    const obsoleteLines = Array.from({ length: 65 }, (_, i) => `export const gone${i + 1} = ${i + 1};`);
    writeFileSync(join(repo, 'src', 'obsolete.ts'), obsoleteLines.join('\n') + '\n', 'utf8');
    writeFileSync(join(repo, 'src', 'keep.ts'), 'export const keep = 1;\n', 'utf8');
    execFileSync('git', ['add', 'src/obsolete.ts', 'src/keep.ts'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'chore: seed files'], { cwd: repo });

    const setupKv = parseKv(runOps(['setup', 'docs/plan.md'], repo).stdout);
    const baseSha = setupKv.HEAD;

    rmSync(join(repo, 'src', 'obsolete.ts'));
    writeFileSync(join(repo, 'src', 'keep.ts'), 'export const keep = 2;\n', 'utf8');
    const srtLines = Array.from({ length: 60 }, (_, i) => `${i + 1}\n00:00:0${i % 10},000 --> 00:00:0${(i % 10) + 1},000\nLine ${i + 1}\n`);
    writeFileSync(join(repo, 'out', 'track.srt'), srtLines.join('\n'), 'utf8');

    const res = runOps(
      [
        'commit-package',
        '--summarize-deleted',
        '--summarize-generated',
        'docs/plan.md',
        baseSha,
        '-m',
        'chore: teardown obsolete module and add subtitle',
        '--',
        'src/obsolete.ts',
        'src/keep.ts',
        'out/track.srt',
      ],
      repo,
    );
    assert.equal(res.status, 0, res.stderr);
    const kv = parseKv(res.stdout);

    assert.equal(kv.COMMITS, '1');
    assert.equal(kv.SUMMARIZED_DELETED_FILES, '1');
    assert.equal(kv.SUMMARIZED_GENERATED_FILES, '1');

    const diffBody = readFileSync(kv.DIFF_PATH, 'utf8');
    assert.ok(diffBody.includes('1|+export const keep = 2;'));
    assert.ok(diffBody.includes('deleted-file diff lines omitted'));
    assert.ok(diffBody.includes('generated/data diff lines omitted'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

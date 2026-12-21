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
    assert.ok(diffBody.includes('+Updated.'));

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

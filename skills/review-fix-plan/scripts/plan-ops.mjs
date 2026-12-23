#!/usr/bin/env node
/**
 * Cross-platform Node.js helper for /dev-kit:review-fix-plan.
 * Replaces ad-hoc PowerShell setup, repo-index, baseline, fast-path, and diff scripts
 * so Windows Sandbox runs stay deterministic, UTF-8 byte-safe, and free of regex/quoting bugs.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';

const DEFAULT_CHUNK_MAX_LINES = 800;
const DEFAULT_CHUNK_MAX_BYTES = 44000;
const INLINE_DIFF_MAX_LINES = 180;
const INLINE_DIFF_MAX_BYTES = 12000;
const FRESH_RESET_DIFF_MAX_LINES = 200;
const FRESH_RESET_DIFF_MAX_BYTES = 20000;
const REPO_INDEX_MAX_FILE_LINES = 260;
const REPO_INDEX_MAX_SYMBOLS_PER_FILE = 16;
const REPO_INDEX_MAX_TOC_LINES = 70;
const WORKSPACE_WALK_MAX_FILES = 8000;
const ONE_HOP_IMPORT_LIMIT = 15;

const SKIP_WALK_DIRS = new Set([
  '.git', 'node_modules', '.venv', 'venv', '__pycache__', '.next', '.turbo',
  'dist', 'build', 'coverage', 'work', 'out', '.cache', '.pytest_cache',
]);

const SCOPE_SENSITIVE_MANIFESTS = new Set([
  'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock',
  'tsconfig.json', 'jsconfig.json', 'biome.json', 'biome.jsonc',
  'pyproject.toml', 'requirements.txt', 'poetry.lock', 'uv.lock',
  'cargo.toml', 'cargo.lock', 'go.mod', 'go.sum', '.gitignore', 'makefile',
  'vitest.config.ts', 'vitest.config.mts', 'vitest.config.js',
  'vite.config.ts', 'vite.config.mts', 'vite.config.js',
  'jest.config.ts', 'jest.config.js', 'jest.config.cjs',
  'eslint.config.mjs', 'eslint.config.js', 'eslint.config.cjs',
  'playwright.config.ts', 'next.config.ts', 'next.config.mjs', 'next.config.js',
]);

const SUBPROJECT_MANIFESTS = ['package.json', 'tsconfig.json', 'pyproject.toml'];

const JS_TS_IMPORT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs',
]);

const RELATIVE_IMPORT_CANDIDATE_SUFFIXES = [
  '', '.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx', '/index.js',
];

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.ico', '.avif', '.heic', '.heif',
  '.mp4', '.mov', '.webm', '.mkv', '.avi', '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac',
  '.pdf', '.zip', '.tar', '.gz', '.7z', '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.exe', '.dll', '.so', '.dylib', '.wasm', '.sqlite', '.db', '.psd', '.ai', '.pyc',
]);

const CODE_SYMBOL_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs', '.cs',
]);

const KNOWN_TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs', '.cs',
  '.java', '.kt', '.rb', '.php', '.sql', '.json', '.jsonc', '.yaml', '.yml', '.toml',
  '.css', '.scss', '.sass', '.less', '.html', '.htm', '.xml', '.svg', '.md', '.mdx',
  '.txt', '.env', '.sh', '.ps1', '.bat', '.cmd', '.graphql', '.gql', '.prisma', '.proto',
]);

const KNOWN_ROOT_FILES = new Set([
  'README.md', 'SETUP.md', 'AGENTS.md', 'GEMINI.md', 'CLAUDE.md', 'CHANGELOG.md',
  '.gitignore', 'package.json', 'tsconfig.json', 'biome.json', 'biome.jsonc', 'pyproject.toml',
  'Cargo.toml', 'go.mod', 'next.config.ts', 'next.config.mjs', 'next.config.js',
  'eslint.config.mjs', 'eslint.config.js', 'vitest.config.ts', 'vite.config.ts',
  'playwright.config.ts', 'jest.config.ts', 'jest.config.js', 'vercel.json',
]);

const SYMBOL_PREFIXES = [
  'export ',
  'async def ',
  'def ',
  'class ',
  'pub fn ',
  'pub struct ',
  'pub enum ',
  'pub trait ',
  'func ',
];

function fail(message, code = 2) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function toPosixPath(p) {
  return p.replaceAll('\\', '/');
}

function isAsciiDigit(code) {
  return code >= 48 && code <= 57;
}

function runGit(args, cwd, allowFail = false) {
  const res = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });

  if (res.error) {
    fail(`git failed: ${res.error.message}`, 2);
  }

  if (res.status !== 0 && !allowFail) {
    const errText = (res.stderr || res.stdout || '').trim();
    fail(errText || `git ${args.join(' ')} exited with ${res.status}`, res.status || 1);
  }

  return res;
}

function resolveRepoRoot(cwd) {
  const res = runGit(['rev-parse', '--show-toplevel'], cwd, true);

  if (res.status !== 0 || !res.stdout.trim()) {
    return realpathSync(cwd);
  }

  return realpathSync(res.stdout.trim());
}

function countExactLines(text) {
  if (text.length === 0) {
    return 0;
  }

  let count = 1;

  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) {
      count += 1;
    }
  }

  if (text.charCodeAt(text.length - 1) === 10) {
    count -= 1;
  }

  return count;
}

function sha256File(filePath) {
  const buf = readFileSync(filePath);
  return createHash('sha256').update(buf).digest('hex').toUpperCase();
}

function readUtf8TextIfNotBinary(filePath) {
  if (BINARY_EXTENSIONS.has(extname(filePath).toLowerCase())) {
    return null;
  }

  const buf = readFileSync(filePath);
  const probeLen = Math.min(buf.length, 4096);

  for (let i = 0; i < probeLen; i += 1) {
    if (buf[i] === 0) {
      return null;
    }
  }

  return buf.toString('utf8');
}

function computeSafeChunkRanges(text, maxLines = DEFAULT_CHUNK_MAX_LINES, maxBytes = DEFAULT_CHUNK_MAX_BYTES) {
  if (text.length === 0) {
    return '';
  }

  const lines = text.split('\n');

  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  if (lines.length === 0) {
    return '';
  }

  const ranges = [];
  let chunkStart = 1;
  let chunkLines = 0;
  let chunkBytes = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const lineBytes = Buffer.byteLength(lines[i], 'utf8') + 1;

    if (chunkLines > 0 && (chunkLines + 1 > maxLines || chunkBytes + lineBytes > maxBytes)) {
      ranges.push(`${chunkStart}-${i}`);
      chunkStart = i + 1;
      chunkLines = 0;
      chunkBytes = 0;
    }

    chunkLines += 1;
    chunkBytes += lineBytes;
  }

  ranges.push(`${chunkStart}-${lines.length}`);
  return ranges.join(',');
}

function stepCodeFence(line, state) {
  const trimmed = line.trimStart();

  if (trimmed.length < 3) {
    return;
  }

  const ch = trimmed[0];

  if (ch !== '`' && ch !== '~') {
    return;
  }

  let runLen = 0;

  while (runLen < trimmed.length && trimmed[runLen] === ch) {
    runLen += 1;
  }

  if (runLen < 3) {
    return;
  }

  if (!state.in) {
    state.in = true;
    state.ch = ch;
    state.len = runLen;
    return;
  }

  if (state.ch === ch && runLen >= state.len && trimmed.slice(runLen).trim().length === 0) {
    state.in = false;
    state.ch = '';
    state.len = 0;
  }
}

function parseHeading(line) {
  let level = 0;

  while (level < line.length && line[level] === '#') {
    level += 1;
  }

  if (level === 0 || level > 6 || line[level] !== ' ') {
    return null;
  }

  return { level, text: line.slice(level + 1).trim() };
}

function isTaskHeading(line) {
  const heading = parseHeading(line);

  if (!heading) {
    return false;
  }

  const lower = heading.text.toLowerCase();
  return lower.startsWith('task ') || lower.startsWith('task:');
}

function stripTrailingLineRange(token) {
  const colonIdx = token.lastIndexOf(':');

  if (colonIdx <= 1) {
    return token;
  }

  const suffix = token.slice(colonIdx + 1);

  if (suffix.length === 0) {
    return token;
  }

  let hasDigit = false;

  for (let i = 0; i < suffix.length; i += 1) {
    const code = suffix.charCodeAt(i);

    if (isAsciiDigit(code)) {
      hasDigit = true;
    } else if (code !== 45 && code !== 44 && code !== 76 && code !== 108) {
      // Allow '-', ',', 'L', 'l' in suffixes like :10-40, :10,20, or :L10-L40
      return token;
    }
  }

  return hasDigit ? token.slice(0, colonIdx) : token;
}

function isWindowsDrivePath(value) {
  return (
    value.length >= 3 &&
    value[1] === ':' &&
    value[2] === '/' &&
    ((value[0] >= 'a' && value[0] <= 'z') || (value[0] >= 'A' && value[0] <= 'Z'))
  );
}

function parseFileUri(raw) {
  if (!raw.toLowerCase().startsWith('file://')) {
    return null;
  }

  let rest = raw.slice('file://'.length);

  if (rest.toLowerCase().startsWith('localhost/')) {
    rest = rest.slice('localhost'.length);
  }

  let decoded = rest;

  try {
    decoded = decodeURIComponent(rest);
  } catch {
    decoded = rest;
  }

  // Strip leading slash before Windows drive letters (e.g., file:///f:/projects/... -> f:/projects/...)
  if (
    decoded.length >= 3 &&
    decoded[0] === '/' &&
    decoded[2] === ':' &&
    ((decoded[1] >= 'a' && decoded[1] <= 'z') || (decoded[1] >= 'A' && decoded[1] <= 'Z'))
  ) {
    decoded = decoded.slice(1);
  }

  const hashIdx = decoded.indexOf('#');
  const withoutAnchor = hashIdx > 0 ? decoded.slice(0, hashIdx) : decoded;
  const normalized = stripTrailingLineRange(withoutAnchor.replaceAll('\\', '/'));

  return normalized.length > 0 ? normalized : null;
}

function cleanPathToken(rawToken) {
  let token = rawToken.trim();

  while (token.length > 0 && '(["\'<'.includes(token[0])) {
    token = token.slice(1);
  }

  while (token.length > 0 && ')]"\'>,.;'.includes(token[token.length - 1])) {
    token = token.slice(0, -1);
  }

  const fileUriPath = parseFileUri(token);

  if (fileUriPath) {
    if (
      fileUriPath.length > 260 ||
      fileUriPath.includes('*') ||
      fileUriPath.includes('<') ||
      fileUriPath.includes('>')
    ) {
      return null;
    }

    return fileUriPath;
  }

  if (
    token.length === 0 ||
    token.length > 260 ||
    token.includes(' ') ||
    token.includes('://') ||
    token.includes('*') ||
    token.includes('<') ||
    token.includes('>') ||
    token.startsWith('-') ||
    token.startsWith('/') ||
    token.startsWith('@/')
  ) {
    return null;
  }

  const hashIdx = token.indexOf('#');
  const withoutAnchor = hashIdx > 0 ? token.slice(0, hashIdx) : token;
  const normalized = stripTrailingLineRange(withoutAnchor.replaceAll('\\', '/'));

  if (normalized.length === 0) {
    return null;
  }

  return normalized;
}

function collectLinePathTokens(line, { includeLinkText = false } = {}) {
  const tokens = [];
  let cursor = 0;

  while (cursor < line.length) {
    const open = line.indexOf('`', cursor);

    if (open === -1) {
      break;
    }

    const close = line.indexOf('`', open + 1);

    if (close === -1) {
      break;
    }

    const span = line.slice(open + 1, close).trim();
    tokens.push(span);

    // Also inspect whitespace-delimited tokens inside short command/snippet backticks (e.g., `npx vitest run src/...`)
    if (span.includes(' ')) {
      for (const part of span.split(/\s+/)) {
        if (part.includes('/') || KNOWN_ROOT_FILES.has(part)) {
          tokens.push(part);
        }
      }
    }

    cursor = close + 1;
  }

  cursor = 0;

  while (cursor < line.length) {
    const open = line.indexOf('](', cursor);

    if (open === -1) {
      break;
    }

    const close = line.indexOf(')', open + 2);

    if (close === -1) {
      break;
    }

    tokens.push(line.slice(open + 2, close).trim());

    if (includeLinkText) {
      const labelStart = line.lastIndexOf('[', open - 1);

      if (labelStart !== -1 && labelStart + 1 < open) {
        tokens.push(line.slice(labelStart + 1, open).trim());
      }
    }

    cursor = close + 1;
  }

  return tokens;
}

function resolveCandidateRepoFile(rawToken, repoRoot, posixRoot, rootPrefix, baseDir = null) {
  const cleaned = cleanPathToken(rawToken);

  if (!cleaned) {
    return null;
  }

  const isAbsPath = isAbsolute(cleaned) || isWindowsDrivePath(cleaned);
  const isParentRelative = cleaned.startsWith('../');

  if (!isAbsPath && cleaned.includes('..') && (!baseDir || !isParentRelative)) {
    return null;
  }

  const stripped = cleaned.startsWith('./') ? cleaned.slice(2) : cleaned;

  if (!isAbsPath && !stripped.includes('/') && !KNOWN_ROOT_FILES.has(stripped)) {
    return null;
  }

  const candidateAbs = isAbsPath
    ? resolve(cleaned)
    : baseDir && (isParentRelative || cleaned.startsWith('./'))
      ? resolve(baseDir, cleaned)
      : resolve(repoRoot, stripped);

  if (!existsSync(candidateAbs)) {
    return null;
  }

  let st;

  try {
    st = statSync(candidateAbs);
  } catch {
    return null;
  }

  if (!st.isFile() || st.size > 2 * 1024 * 1024) {
    return null;
  }

  const realPosix = toPosixPath(realpathSync(candidateAbs));
  const realCompare = process.platform === 'win32' ? realPosix.toLowerCase() : realPosix;

  if (!realCompare.startsWith(rootPrefix)) {
    return null;
  }

  return {
    absPath: candidateAbs,
    relPosix: realPosix.slice(posixRoot.length + 1),
  };
}

function looksLikePlannedMissingRepoPath(rawToken) {
  const cleaned = cleanPathToken(rawToken);

  if (
    !cleaned ||
    cleaned.includes('..') ||
    isAbsolute(cleaned) ||
    cleaned.startsWith('/') ||
    isWindowsDrivePath(cleaned)
  ) {
    return null;
  }

  const stripped = cleaned.startsWith('./') ? cleaned.slice(2) : cleaned;

  if (!stripped.includes('/')) {
    return null;
  }

  // Exclude API routes like /api/journal or api/journal (no file extension) and CLI flags.
  const ext = extname(stripped).toLowerCase();

  if (!KNOWN_TEXT_EXTENSIONS.has(ext)) {
    return null;
  }

  // Require sane first segment (avoid strings like `foo/bar.ts` inside URLs or expressions).
  const firstSeg = stripped.slice(0, stripped.indexOf('/'));

  if (firstSeg.length === 0 || firstSeg.includes('(') || firstSeg.includes('{') || firstSeg.includes('=')) {
    return null;
  }

  return stripped;
}

function isSpecLabeledLine(line) {
  const lower = line.toLowerCase();
  return (
    lower.includes('spec:') ||
    lower.includes('spec**:') ||
    lower.includes('**spec') ||
    lower.includes('design:') ||
    lower.includes('design**:') ||
    lower.includes('**design')
  );
}

function extractLinkedSpec(rawLines, repoRoot, planAbs, planRelPosix) {
  const fence = { in: false, ch: '', len: 0 };
  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const rootPrefix = process.platform === 'win32' ? `${posixRoot.toLowerCase()}/` : `${posixRoot}/`;
  const planCompare = process.platform === 'win32' ? planRelPosix.toLowerCase() : planRelPosix;
  const planDir = dirname(planAbs);
  const seen = new Set();
  let preferred = null;
  let fallback = null;

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const line = rawLines[idx];
    stepCodeFence(line, fence);

    if (fence.in) {
      continue;
    }

    if (isTaskHeading(line)) {
      break;
    }

    const labeled = isSpecLabeledLine(line);

    for (const token of collectLinePathTokens(line, { includeLinkText: true })) {
      const resolved = resolveCandidateRepoFile(token, repoRoot, posixRoot, rootPrefix, planDir);

      if (!resolved || !resolved.relPosix.toLowerCase().endsWith('.md')) {
        continue;
      }

      const relCompare = process.platform === 'win32' ? resolved.relPosix.toLowerCase() : resolved.relPosix;

      if (relCompare === planCompare || seen.has(relCompare)) {
        continue;
      }

      seen.add(relCompare);
      const lower = resolved.relPosix.toLowerCase();

      if (lower.includes('spec') || lower.includes('design')) {
        preferred = resolved;
        break;
      }

      if (labeled && !fallback) {
        fallback = resolved;
      }
    }

    if (preferred) {
      break;
    }
  }

  return preferred || fallback;
}

function discoverRepoRules(repoRoot) {
  const found = new Set();
  const addIfFile = (relPosix) => {
    const abs = join(repoRoot, relPosix);

    if (existsSync(abs) && statSync(abs).isFile()) {
      found.add(relPosix);
    }
  };

  for (const rootFile of ['AGENTS.md', 'GEMINI.md', 'CLAUDE.md', '.github/copilot-instructions.md']) {
    addIfFile(rootFile);
  }

  const githubDir = join(repoRoot, '.github');

  if (existsSync(githubDir) && statSync(githubDir).isDirectory()) {
    for (const entry of readdirSync(githubDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().includes('instructions') && entry.name.endsWith('.md')) {
        found.add(`.github/${entry.name}`);
      }
    }
  }

  for (const dirRel of ['.agents/rules', '.github/instructions']) {
    const dirAbs = join(repoRoot, dirRel);

    if (!existsSync(dirAbs) || !statSync(dirAbs).isDirectory()) {
      continue;
    }

    for (const entry of readdirSync(dirAbs, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        found.add(`${dirRel}/${entry.name}`);
      }
    }
  }

  for (const skillsRel of ['.agents/skills', '.github/skills']) {
    const skillsAbs = join(repoRoot, skillsRel);

    if (!existsSync(skillsAbs) || !statSync(skillsAbs).isDirectory()) {
      continue;
    }

    for (const entry of readdirSync(skillsAbs, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue;
      }

      const skillEntry = `${skillsRel}/${entry.name}/SKILL.md`;
      addIfFile(skillEntry);
    }
  }

  return Array.from(found).sort();
}

const GENERIC_SKILL_STOP_TOKENS = new Set([
  'skill.md', 'agents.md', 'gemini.md', 'claude.md', 'readme.md', 'setup.md',
  'package.json', 'tsconfig.json', 'pyproject.toml', 'index.ts', 'index.tsx', 'index.js',
]);

function extractFrontmatterDescription(text) {
  const normalized = text.replaceAll('\r\n', '\n');

  if (!normalized.startsWith('---\n')) {
    return '';
  }

  const endIdx = normalized.indexOf('\n---\n', 4);

  if (endIdx === -1) {
    return '';
  }

  const fmLines = normalized.slice(4, endIdx).split('\n');
  const descParts = [];
  let inDesc = false;

  for (const rawLine of fmLines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('description:')) {
      inDesc = true;
      const val = trimmed.slice('description:'.length).trim();

      if (val && val !== '>' && val !== '>-' && val !== '|' && val !== '|-') {
        descParts.push(val);
      }

      continue;
    }

    if (inDesc) {
      if (rawLine.startsWith(' ') || rawLine.startsWith('\t')) {
        descParts.push(trimmed);
      } else {
        inDesc = false;
      }
    }
  }

  return descParts.join(' ');
}

function isTokenBoundaryChar(code) {
  return !(
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95
  );
}

function containsWholeToken(haystackLower, needleLower) {
  let start = 0;

  while (start < haystackLower.length) {
    const idx = haystackLower.indexOf(needleLower, start);

    if (idx === -1) {
      return false;
    }

    const beforeOk = idx === 0 || isTokenBoundaryChar(haystackLower.charCodeAt(idx - 1));
    const afterIdx = idx + needleLower.length;
    const afterOk = afterIdx >= haystackLower.length || isTokenBoundaryChar(haystackLower.charCodeAt(afterIdx));

    if (beforeOk && afterOk) {
      return true;
    }

    start = idx + 1;
  }

  return false;
}

function extractSkillDomainTokens(text) {
  const fileTokens = new Set();
  const snakeTokens = new Set();
  const camelTokens = new Set();
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (
      (ch >= 'a' && ch <= 'z') ||
      (ch >= 'A' && ch <= 'Z') ||
      ch === '_'
    ) {
      const start = i;
      i += 1;

      while (i < text.length) {
        const c = text[i];

        if (
          (c >= 'a' && c <= 'z') ||
          (c >= 'A' && c <= 'Z') ||
          (c >= '0' && c <= '9') ||
          c === '_' ||
          c === '.' ||
          c === '/' ||
          c === '-'
        ) {
          i += 1;
        } else {
          break;
        }
      }

      let raw = text.slice(start, i);

      while (raw.length > 0 && (raw.endsWith('.') || raw.endsWith('-') || raw.endsWith('/'))) {
        raw = raw.slice(0, -1);
      }

      if (raw.length < 4) {
        continue;
      }

      const lower = raw.toLowerCase();
      const base = lower.includes('/') ? lower.slice(lower.lastIndexOf('/') + 1) : lower;

      if (GENERIC_SKILL_STOP_TOKENS.has(base) || lower.endsWith('/skill.md')) {
        continue;
      }

      const ext = extname(base);

      if (ext.length >= 2 && KNOWN_TEXT_EXTENSIONS.has(ext) && !base.startsWith('.')) {
        fileTokens.add(base);

        if (raw.includes('/')) {
          fileTokens.add(lower);
        }

        continue;
      }

      if (!raw.includes('/') && !raw.includes('.') && !raw.includes('-')) {
        const hasUnderscore = raw.includes('_') && raw.length >= 6 && !raw.startsWith('_');

        if (hasUnderscore) {
          snakeTokens.add(lower);
          continue;
        }

        let hasUpper = false;
        let hasLower = false;

        for (let k = 1; k < raw.length; k += 1) {
          const code = raw.charCodeAt(k);

          if (code >= 65 && code <= 90) {
            hasUpper = true;
          } else if (code >= 97 && code <= 122) {
            hasLower = true;
          }
        }

        if (raw.length >= 6 && hasUpper && hasLower) {
          camelTokens.add(lower);
        }
      }
    } else {
      i += 1;
    }
  }

  return { fileTokens, snakeTokens, camelTokens };
}

function loadAgentsSkillContextMap(repoRoot) {
  const byRel = new Map();

  if (!repoRoot) {
    return byRel;
  }

  const agentsPath = join(repoRoot, 'AGENTS.md');

  if (!existsSync(agentsPath)) {
    return byRel;
  }

  const text = readUtf8TextIfNotBinary(agentsPath);

  if (!text) {
    return byRel;
  }

  for (const rawLine of text.split('\n')) {
    const lower = rawLine.toLowerCase();

    if (!lower.includes('/skill.md')) {
      continue;
    }

    for (const token of collectLinePathTokens(rawLine)) {
      const cleaned = cleanPathToken(token);

      if (cleaned && cleaned.toLowerCase().endsWith('/skill.md')) {
        const key = cleaned.toLowerCase();
        const prev = byRel.get(key) || '';
        byRel.set(key, `${prev}\n${rawLine}`);
      }
    }
  }

  return byRel;
}

function partitionRepoRules(repoRules, planText, specText, repoRoot = null) {
  const corpus = `${planText}\n${specText || ''}`.toLowerCase();
  const agentsMap = loadAgentsSkillContextMap(repoRoot);
  const referenced = [];
  const other = [];

  for (const rel of repoRules) {
    const lower = rel.toLowerCase();
    const isSkillEntry =
      (lower.startsWith('.agents/skills/') || lower.startsWith('.github/skills/')) &&
      lower.endsWith('/skill.md');

    if (!isSkillEntry) {
      referenced.push(rel);
      continue;
    }

    const parts = lower.split('/');
    const skillName = parts.length >= 3 ? parts[2] : '';

    if (corpus.includes(lower) || (skillName.length > 0 && corpus.includes(skillName))) {
      referenced.push(rel);
      continue;
    }

    // Secondary match: check high-signal domain tokens from skill frontmatter description & AGENTS.md reference line.
    let matched = false;

    if (repoRoot) {
      const skillAbs = join(repoRoot, rel);
      const skillText = existsSync(skillAbs) ? readUtf8TextIfNotBinary(skillAbs) : null;
      const desc = skillText ? extractFrontmatterDescription(skillText) : '';
      const agentsLine = agentsMap.get(lower) || '';
      const { fileTokens, snakeTokens, camelTokens } = extractSkillDomainTokens(`${desc}\n${agentsLine}`);

      let fileHits = 0;
      let snakeHits = 0;
      let camelHits = 0;

      for (const tok of fileTokens) {
        if (containsWholeToken(corpus, tok)) {
          fileHits += 1;
        }
      }

      for (const tok of snakeTokens) {
        if (containsWholeToken(corpus, tok)) {
          snakeHits += 1;
        }
      }

      for (const tok of camelTokens) {
        if (containsWholeToken(corpus, tok)) {
          camelHits += 1;
        }
      }

      const totalHits = fileHits + snakeHits + camelHits;

      if (fileTokens.size > 0) {
        if (
          (fileHits >= 1 && (totalHits >= 2 || (snakeTokens.size === 0 && camelTokens.size === 0))) ||
          (fileHits === 0 && snakeHits >= 2)
        ) {
          matched = true;
        }
      } else if (totalHits >= 2 || (snakeHits >= 1 && camelTokens.size === 0)) {
        matched = true;
      }
    }

    if (matched) {
      referenced.push(rel);
    } else {
      other.push(rel);
    }
  }

  return { referenced, other };
}

function isPrivatePythonSymbol(relPosix, line) {
  if (!relPosix.toLowerCase().endsWith('.py')) {
    return false;
  }

  return line.startsWith('def _') || line.startsWith('async def _');
}

function isIdentStart(code) {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isIdentPart(code) {
  return isIdentStart(code) || isAsciiDigit(code);
}

function extractIdentifiers(text) {
  const ids = new Set();
  let i = 0;

  while (i < text.length) {
    if (!isIdentStart(text.charCodeAt(i))) {
      i += 1;
      continue;
    }

    const start = i;
    i += 1;

    while (i < text.length && isIdentPart(text.charCodeAt(i))) {
      i += 1;
    }

    if (i - start >= 3) {
      ids.add(text.slice(start, i));
    }
  }

  return ids;
}

function extractDeclaredSymbolName(line) {
  let rest = line.trim();
  const leadingKeywords = [
    'export default ',
    'export declare ',
    'export async ',
    'export ',
    'async ',
    'pub ',
  ];

  for (const kw of leadingKeywords) {
    if (rest.startsWith(kw)) {
      rest = rest.slice(kw.length).trimStart();
    }
  }

  const declKeywords = [
    'const ', 'let ', 'var ', 'function ', 'class ', 'interface ', 'type ', 'enum ',
    'def ', 'fn ', 'struct ', 'trait ', 'func ',
  ];

  for (const kw of declKeywords) {
    if (rest.startsWith(kw)) {
      rest = rest.slice(kw.length).trimStart();
      break;
    }
  }

  if (rest.length === 0 || !isIdentStart(rest.charCodeAt(0))) {
    return null;
  }

  let end = 1;

  while (end < rest.length && isIdentPart(rest.charCodeAt(end))) {
    end += 1;
  }

  return rest.slice(0, end);
}

function buildWorkspaceBasenameMap(repoRoot) {
  const byBase = new Map();
  const stack = [''];
  let fileCount = 0;

  while (stack.length > 0 && fileCount < WORKSPACE_WALK_MAX_FILES) {
    const relDir = stack.pop();
    const absDir = relDir.length > 0 ? join(repoRoot, relDir) : repoRoot;
    let entries;

    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_WALK_DIRS.has(entry.name.toLowerCase())) {
          stack.push(relDir.length > 0 ? `${relDir}/${entry.name}` : entry.name);
        }

        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      fileCount += 1;
      const ext = extname(entry.name).toLowerCase();

      if (!KNOWN_TEXT_EXTENSIONS.has(ext)) {
        continue;
      }

      const relPosix = relDir.length > 0 ? `${relDir}/${entry.name}` : entry.name;
      const key = entry.name.toLowerCase();
      let list = byBase.get(key);

      if (!list) {
        list = [];
        byBase.set(key, list);
      }

      if (list.length < 4) {
        list.push(relPosix);
      }
    }
  }

  return byBase;
}

function resolveUniqueBasenameToken(rawToken, basenameMap, repoRoot) {
  const cleaned = cleanPathToken(rawToken);

  if (!cleaned || cleaned.includes('/') || cleaned.includes('..') || isAbsolute(cleaned) || isWindowsDrivePath(cleaned)) {
    return null;
  }

  const ext = extname(cleaned).toLowerCase();

  if (!KNOWN_TEXT_EXTENSIONS.has(ext)) {
    return null;
  }

  const matches = basenameMap.get(cleaned.toLowerCase());

  if (!matches || matches.length !== 1) {
    return null;
  }

  const relPosix = matches[0];
  const absPath = join(repoRoot, relPosix);

  if (!existsSync(absPath)) {
    return null;
  }

  let st;

  try {
    st = statSync(absPath);
  } catch {
    return null;
  }

  if (!st.isFile() || st.size > 2 * 1024 * 1024) {
    return null;
  }

  return { absPath, relPosix };
}

function extractRelativeImportSpecifiers(text) {
  const specifiers = [];
  const lines = text.split('\n');

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed.startsWith('import ') && !trimmed.startsWith('export ')) {
      continue;
    }

    const fromIdx = trimmed.indexOf(' from ');
    const searchStart = fromIdx !== -1 ? fromIdx + 6 : trimmed.startsWith('import ') ? 7 : -1;

    if (searchStart === -1) {
      continue;
    }

    const rest = trimmed.slice(searchStart).trimStart();

    if (rest.length < 4 || (rest[0] !== '"' && rest[0] !== "'")) {
      continue;
    }

    const quote = rest[0];
    const closeIdx = rest.indexOf(quote, 1);

    if (closeIdx === -1) {
      continue;
    }

    const spec = rest.slice(1, closeIdx).trim();

    if (spec.startsWith('./') || spec.startsWith('../')) {
      specifiers.push(spec);
    }
  }

  return specifiers;
}

function resolveRelativeCodeImport(sourceAbsPath, specifier, repoRoot, posixRoot, rootPrefix) {
  const baseDir = dirname(sourceAbsPath);
  const rawTarget = resolve(baseDir, specifier);

  for (const suffix of RELATIVE_IMPORT_CANDIDATE_SUFFIXES) {
    const candidate = `${rawTarget}${suffix}`;

    if (!existsSync(candidate)) {
      continue;
    }

    let st;

    try {
      st = statSync(candidate);
    } catch {
      continue;
    }

    if (!st.isFile() || st.size > 2 * 1024 * 1024) {
      continue;
    }

    const realPosix = toPosixPath(realpathSync(candidate));
    const realCompare = process.platform === 'win32' ? realPosix.toLowerCase() : realPosix;

    if (!realCompare.startsWith(rootPrefix) || realCompare.includes('/node_modules/')) {
      continue;
    }

    return {
      absPath: candidate,
      relPosix: realPosix.slice(posixRoot.length + 1),
    };
  }

  return null;
}

function addFileIfExists(existingFiles, skipSet, repoRoot, relPosix) {
  const lower = relPosix.toLowerCase();

  if (existingFiles.has(lower) || skipSet.has(lower)) {
    return false;
  }

  const absPath = join(repoRoot, relPosix);

  if (!existsSync(absPath)) {
    return false;
  }

  let st;

  try {
    st = statSync(absPath);
  } catch {
    return false;
  }

  if (!st.isFile() || st.size > 2 * 1024 * 1024) {
    return false;
  }

  existingFiles.set(lower, { absPath, relPosix });
  return true;
}

function extractHeadingLineMap(text, { includeStepBullets = false, maxEntries = 45 } = {}) {
  const rawLines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const fence = { in: false, ch: '', len: 0 };
  const entries = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    stepCodeFence(line, fence);

    if (fence.in) {
      continue;
    }

    const heading = parseHeading(line);

    if (heading && (heading.level === 2 || heading.level === 3)) {
      const prefix = '#'.repeat(heading.level);
      const label = heading.text.length > 90 ? `${heading.text.slice(0, 87)}...` : heading.text;
      entries.push(`L${i + 1}: ${prefix} ${label}`);
    } else if (includeStepBullets) {
      const trimmed = line.trim();

      if (trimmed.startsWith('- [ ] **Step') || trimmed.startsWith('- [x] **Step') || trimmed.startsWith('- **Step')) {
        const label = trimmed.length > 90 ? `${trimmed.slice(0, 87)}...` : trimmed;
        entries.push(`L${i + 1}:   ${label}`);
      }
    }

    if (entries.length >= maxEntries) {
      break;
    }
  }

  return entries;
}

function collapseSpaces(text) {
  let out = '';
  let prevSpace = false;

  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    const isSpace = code === 32 || code === 9 || code === 10 || code === 13;

    if (isSpace) {
      if (!prevSpace && out.length > 0) {
        out += ' ';
        prevSpace = true;
      }
    } else {
      out += text[i];
      prevSpace = false;
    }
  }

  return out.endsWith(' ') ? out.slice(0, -1) : out;
}

function clipSummary(text, maxLen = 180) {
  return text.length > maxLen ? `${text.slice(0, maxLen - 3)}...` : text;
}

function countDelimiterDelta(line, openChar, closeChar) {
  let delta = 0;
  let inQuote = '';

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];

    if (inQuote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === inQuote) {
        inQuote = '';
      }

      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      inQuote = ch;
    } else if (ch === openChar) {
      delta += 1;
    } else if (ch === closeChar) {
      delta -= 1;
    }
  }

  return delta;
}

function extractTsFieldName(trimmedLine) {
  let rest = trimmedLine;

  if (rest.startsWith('readonly ')) {
    rest = rest.slice('readonly '.length).trimStart();
  }

  if (rest.length === 0 || !isIdentStart(rest.charCodeAt(0))) {
    return null;
  }

  let end = 1;

  while (end < rest.length && isIdentPart(rest.charCodeAt(end))) {
    end += 1;
  }

  const after = rest.slice(end).trimStart();

  if (after.startsWith(':') || after.startsWith('?:')) {
    return rest.slice(0, end);
  }

  return null;
}

function condenseSymbolLine(lines, startIdx) {
  const first = lines[startIdx].trim();

  // Case 1: multi-line function / method signature with unclosed '('
  const openParen = first.indexOf('(');

  if (openParen !== -1 && countDelimiterDelta(first, '(', ')') > 0) {
    const parts = [first];
    let depth = countDelimiterDelta(first, '(', ')');
    const limit = Math.min(lines.length, startIdx + 12);

    for (let j = startIdx + 1; j < limit && depth > 0; j += 1) {
      const next = lines[j].trim();

      if (next.length === 0 || next.startsWith('#') || next.startsWith('//')) {
        continue;
      }

      parts.push(next);
      depth += countDelimiterDelta(next, '(', ')');
    }

    const joined = collapseSpaces(parts.join(' '))
      .replaceAll('( ', '(')
      .replaceAll(' )', ')')
      .replaceAll(', )', ')')
      .replaceAll(',)', ')');
    return clipSummary(joined, 180);
  }

  // Case 2: multi-line TS export type / interface ending with '{'
  if ((first.startsWith('export type ') || first.startsWith('export interface ')) && first.endsWith('{')) {
    const fields = [];
    let depth = countDelimiterDelta(first, '{', '}');
    const limit = Math.min(lines.length, startIdx + 18);

    for (let j = startIdx + 1; j < limit && depth > 0; j += 1) {
      const next = lines[j].trim();

      if (depth === 1 && !next.startsWith('//') && !next.startsWith('/*') && !next.startsWith('*')) {
        const field = extractTsFieldName(next);

        if (field) {
          fields.push(field);
        }
      }

      depth += countDelimiterDelta(next, '{', '}');
    }

    if (fields.length > 0) {
      return clipSummary(`${first} ${fields.join(', ')} }`, 180);
    }
  }

  return clipSummary(first, 180);
}

const PRIORITY_CONST_HINTS = ['GROUP', 'VALID_', 'SUPPORTED_', 'ALLOWED_', 'FORBIDDEN_', 'DEFAULT_'];

function extractPythonTopLevelConst(lines, startIdx) {
  const raw = lines[startIdx];

  if (raw.length < 6 || raw[0] === ' ' || raw[0] === '\t' || raw[0] === '_') {
    return null;
  }

  let end = 0;
  let hasAlpha = false;

  while (end < raw.length) {
    const code = raw.charCodeAt(end);

    if (code >= 65 && code <= 90) {
      hasAlpha = true;
      end += 1;
    } else if ((code >= 48 && code <= 57) || code === 95) {
      end += 1;
    } else {
      break;
    }
  }

  if (!hasAlpha || end < 4) {
    return null;
  }

  const name = raw.slice(0, end);
  const eqIdx = raw.indexOf('=', end);

  if (eqIdx === -1 || raw[eqIdx + 1] === '=') {
    return null;
  }

  const rhs = raw.slice(eqIdx + 1).trim();

  if (
    !rhs.startsWith('(') &&
    !rhs.startsWith('[') &&
    !rhs.startsWith('{') &&
    !rhs.startsWith('frozenset(')
  ) {
    return null;
  }

  const openChar = rhs.startsWith('[') ? '[' : rhs.startsWith('{') ? '{' : '(';
  const closeChar = openChar === '[' ? ']' : openChar === '{' ? '}' : ')';
  const parts = [raw.trim()];
  let depth = countDelimiterDelta(raw, openChar, closeChar);
  const limit = Math.min(lines.length, startIdx + 6);

  for (let j = startIdx + 1; j < limit && depth > 0; j += 1) {
    const next = lines[j].trim();

    if (next.length === 0 || next.startsWith('#')) {
      continue;
    }

    parts.push(next);
    depth += countDelimiterDelta(next, openChar, closeChar);
  }

  const condensed = clipSummary(
    collapseSpaces(parts.join(' '))
      .replaceAll('( ', '(')
      .replaceAll('[ ', '[')
      .replaceAll('{ ', '{')
      .replaceAll(' )', ')')
      .replaceAll(' ]', ']')
      .replaceAll(' }', '}')
      .replaceAll(',)', ')')
      .replaceAll(',]', ']')
      .replaceAll(',}', '}'),
    180,
  );
  const isHinted = PRIORITY_CONST_HINTS.some((hint) => name.includes(hint));
  return { name, text: `  L${startIdx + 1}: ${condensed}`, isHinted };
}

function extractPythonCliFlags(lines) {
  const flags = [];
  const seen = new Set();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const callIdx = line.indexOf('.add_argument(');

    if (callIdx === -1) {
      continue;
    }

    let snippet = line.slice(callIdx + '.add_argument('.length);

    if (!snippet.includes(')') && i + 1 < lines.length) {
      snippet = `${snippet} ${lines[i + 1].trim()}`;
    }

    let cursor = 0;

    while (cursor < snippet.length) {
      const ch = snippet[cursor];

      if (ch === '"' || ch === "'") {
        const close = snippet.indexOf(ch, cursor + 1);

        if (close === -1) {
          break;
        }

        const val = snippet.slice(cursor + 1, close);

        if (val.startsWith('--') && val.length >= 3 && !val.includes(' ')) {
          if (!seen.has(val)) {
            seen.add(val);
            flags.push(val);
          }
        }

        cursor = close + 1;
      } else if (ch === '=' && snippet.slice(Math.max(0, cursor - 10), cursor).trim().length > 0) {
        // Stop scanning once keyword arguments like default=... or help=... begin.
        break;
      } else {
        cursor += 1;
      }
    }
  }

  if (flags.length === 0) {
    return null;
  }

  return clipSummary(`  CLI flags: ${flags.join(', ')}`, 180);
}

function buildRepoIndex(planText, planRelPosix, specInfo, repoRoot) {
  const rawLines = planText.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const fence = { in: false, ch: '', len: 0 };
  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const rootPrefix = process.platform === 'win32' ? `${posixRoot.toLowerCase()}/` : `${posixRoot}/`;
  const skipSet = new Set([planRelPosix.toLowerCase()]);

  if (specInfo) {
    skipSet.add(specInfo.relPosix.toLowerCase());
  }

  const existingFiles = new Map();
  const missingFiles = new Set();
  const unresolvedBasenameTokens = [];

  for (const line of rawLines) {
    stepCodeFence(line, fence);

    if (fence.in) {
      continue;
    }

    for (const token of collectLinePathTokens(line)) {
      const resolved = resolveCandidateRepoFile(token, repoRoot, posixRoot, rootPrefix);

      if (resolved) {
        const lower = resolved.relPosix.toLowerCase();

        if (skipSet.has(lower) || lower.startsWith('docs/superpowers/')) {
          continue;
        }

        if (!existingFiles.has(lower)) {
          existingFiles.set(lower, resolved);
        }

        continue;
      }

      const missingCandidate = looksLikePlannedMissingRepoPath(token);

      if (missingCandidate) {
        const lower = missingCandidate.toLowerCase();

        if (!skipSet.has(lower) && !lower.startsWith('docs/superpowers/') && !existingFiles.has(lower)) {
          missingFiles.add(missingCandidate);
        }

        continue;
      }

      const cleaned = cleanPathToken(token);

      if (cleaned && !cleaned.includes('/') && KNOWN_TEXT_EXTENSIONS.has(extname(cleaned).toLowerCase())) {
        unresolvedBasenameTokens.push(token);
      }
    }
  }

  // Resolve unique basename-only mentions (e.g., `domProbe.ts`, `sfxCues.ts`) via a fast workspace scan.
  if (unresolvedBasenameTokens.length > 0) {
    const basenameMap = buildWorkspaceBasenameMap(repoRoot);

    for (const token of unresolvedBasenameTokens) {
      const resolved = resolveUniqueBasenameToken(token, basenameMap, repoRoot);

      if (!resolved) {
        continue;
      }

      const lower = resolved.relPosix.toLowerCase();

      if (skipSet.has(lower) || lower.startsWith('docs/superpowers/') || existingFiles.has(lower)) {
        continue;
      }

      existingFiles.set(lower, resolved);
    }
  }

  // Pull 1-hop relative JS/TS imports of already-indexed files so shared helpers (e.g., geometryQa.ts) appear on Turn 1.
  let oneHopAdded = 0;
  const initialExisting = Array.from(existingFiles.values());

  for (const entry of initialExisting) {
    if (oneHopAdded >= ONE_HOP_IMPORT_LIMIT) {
      break;
    }

    if (!JS_TS_IMPORT_EXTENSIONS.has(extname(entry.relPosix).toLowerCase())) {
      continue;
    }

    const sourceText = readUtf8TextIfNotBinary(entry.absPath);

    if (!sourceText) {
      continue;
    }

    for (const spec of extractRelativeImportSpecifiers(sourceText)) {
      if (oneHopAdded >= ONE_HOP_IMPORT_LIMIT) {
        break;
      }

      const target = resolveRelativeCodeImport(entry.absPath, spec, repoRoot, posixRoot, rootPrefix);

      if (!target) {
        continue;
      }

      const lower = target.relPosix.toLowerCase();

      if (skipSet.has(lower) || lower.startsWith('docs/superpowers/') || existingFiles.has(lower)) {
        continue;
      }

      existingFiles.set(lower, target);
      oneHopAdded += 1;
    }
  }

  // Include root .gitignore and active subproject manifests (e.g., video_studio/package.json) when present.
  addFileIfExists(existingFiles, skipSet, repoRoot, '.gitignore');
  const topDirs = new Set();

  for (const entry of existingFiles.values()) {
    const slashIdx = entry.relPosix.indexOf('/');

    if (slashIdx > 0) {
      topDirs.add(entry.relPosix.slice(0, slashIdx));
    }
  }

  for (const manifest of SUBPROJECT_MANIFESTS) {
    addFileIfExists(existingFiles, skipSet, repoRoot, manifest);

    for (const topDir of topDirs) {
      addFileIfExists(existingFiles, skipSet, repoRoot, `${topDir}/${manifest}`);
    }
  }

  // Drop shorthand missing entries that are suffixes of already-resolved existing files
  // (e.g., `keyframe-visual-review/SKILL.md` when `.agents/skills/keyframe-visual-review/SKILL.md` exists).
  const existingLowers = Array.from(existingFiles.keys());
  const filteredMissing = Array.from(missingFiles).filter((rel) => {
    const lower = rel.toLowerCase();

    if (existingFiles.has(lower)) {
      return false;
    }

    const suffix = `/${lower}`;
    return !existingLowers.some((ex) => ex.endsWith(suffix));
  });

  // Merge existing and missing entries sorted by path.
  const allEntries = [
    ...Array.from(existingFiles.values()).map((item) => ({ exists: true, relPosix: item.relPosix, absPath: item.absPath })),
    ...filteredMissing.map((relPosix) => ({ exists: false, relPosix, absPath: null })),
  ].sort((a, b) => a.relPosix.localeCompare(b.relPosix));

  const mentionedIds = extractIdentifiers(`${planText}\n${specInfo ? specInfo.text : ''}`);

  // Pass 1: collect file metadata and public top-level symbols for every referenced file,
  // prioritizing symbols explicitly referenced in the plan or linked spec before remaining exports.
  const records = [];

  for (const entry of allEntries) {
    if (!entry.exists) {
      records.push({ exists: false, lines: 0, bytes: 0, relPosix: entry.relPosix, symbols: [] });
      continue;
    }

    const text = readUtf8TextIfNotBinary(entry.absPath);

    if (text === null) {
      continue;
    }

    const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
    const exactCount = countExactLines(text);
    const bytes = Buffer.byteLength(text, 'utf8');
    const prioritySymbols = [];
    const otherSymbols = [];

    const ext = extname(entry.relPosix).toLowerCase();

    if (CODE_SYMBOL_EXTENSIONS.has(ext)) {
      const isPy = ext === '.py';

      if (isPy) {
        const cliSummary = extractPythonCliFlags(lines);

        if (cliSummary) {
          prioritySymbols.push({ lineNum: 0, text: cliSummary });
        }
      }

      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];

        if (isPrivatePythonSymbol(entry.relPosix, line)) {
          continue;
        }

        if (SYMBOL_PREFIXES.some((prefix) => line.startsWith(prefix))) {
          const trimmed = line.trim();
          const summary = condenseSymbolLine(lines, i);
          const symbolName = extractDeclaredSymbolName(trimmed);
          const item = { lineNum: i + 1, text: `  L${i + 1}: ${summary}` };

          if (symbolName && mentionedIds.has(symbolName)) {
            prioritySymbols.push(item);
          } else {
            otherSymbols.push(item);
          }

          continue;
        }

        if (isPy) {
          const pyConst = extractPythonTopLevelConst(lines, i);

          if (pyConst) {
            const item = { lineNum: i + 1, text: pyConst.text };

            if (pyConst.isHinted || mentionedIds.has(pyConst.name)) {
              prioritySymbols.push(item);
            } else {
              otherSymbols.push(item);
            }
          }
        }
      }
    }

    records.push({
      exists: true,
      lines: exactCount,
      bytes,
      relPosix: entry.relPosix,
      symbols: [...prioritySymbols, ...otherSymbols],
    });
  }

  // Pass 2: always emit every file row first, then allocate remaining symbol budget fairly
  // across all code files via round-robin so early scripts never starve later modules.
  const takeCounts = new Array(records.length).fill(0);
  let symbolBudget = Math.max(0, REPO_INDEX_MAX_FILE_LINES - 2 - records.length);

  while (symbolBudget > 0) {
    let progressed = false;

    for (let i = 0; i < records.length && symbolBudget > 0; i += 1) {
      const cap = Math.min(records[i].symbols.length, REPO_INDEX_MAX_SYMBOLS_PER_FILE);

      if (takeCounts[i] < cap) {
        takeCounts[i] += 1;
        symbolBudget -= 1;
        progressed = true;
      }
    }

    if (!progressed) {
      break;
    }
  }

  const outLines = [
    `# Repo Root: ${posixRoot} (prepend to relative paths when calling read_file)`,
    'Exists | Lines | Bytes | Path',
  ];

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    outLines.push(`${rec.exists} | ${rec.lines} | ${rec.bytes} | ${rec.relPosix}`);

    const selected = rec.symbols.slice(0, takeCounts[i]).sort((a, b) => a.lineNum - b.lineNum);

    for (const sym of selected) {
      outLines.push(sym.text);
    }
  }

  // Append compact Plan & Spec Heading Line-Map so reviewers and triage cite exact line numbers without grep turns.
  const fileBlockEnd = outLines.length;
  const planToc = extractHeadingLineMap(planText, { includeStepBullets: true, maxEntries: 50 });

  if (planToc.length > 0) {
    outLines.push('');
    outLines.push(`## Plan Line Map (${planRelPosix})`);

    for (const item of planToc) {
      if (outLines.length >= fileBlockEnd + REPO_INDEX_MAX_TOC_LINES) {
        break;
      }

      outLines.push(item);
    }
  }

  if (specInfo) {
    const specToc = extractHeadingLineMap(specInfo.text, { includeStepBullets: false, maxEntries: 25 });

    if (specToc.length > 0) {
      outLines.push('');
      outLines.push(`## Spec Line Map (${specInfo.relPosix})`);

      for (const item of specToc) {
        if (outLines.length >= fileBlockEnd + REPO_INDEX_MAX_TOC_LINES + 25) {
          break;
        }

        outLines.push(item);
      }
    }
  }

  return `${outLines.join('\n')}\n`;
}

function getGitBaseline(repoRoot) {
  const headRes = runGit(['rev-parse', 'HEAD'], repoRoot, true);
  const head = headRes.status === 0 ? headRes.stdout.trim() : 'NONE';
  const statusRes = runGit(['status', '--porcelain'], repoRoot, true);
  const rawStatus = statusRes.status === 0 ? statusRes.stdout.replace(/\r?\n$/, '') : '';
  const statusLines = rawStatus.length > 0 ? rawStatus.split(/\r?\n/) : [];
  return { head, rawStatus, statusLines };
}

function printGitStatusBlock(baseline) {
  process.stdout.write(`HEAD=${baseline.head}\n`);
  process.stdout.write(`GIT_STATUS_COUNT=${baseline.statusLines.length}\n`);
  process.stdout.write('GIT_STATUS_START\n');

  if (baseline.rawStatus.length > 0) {
    process.stdout.write(`${baseline.rawStatus}\n`);
  }

  process.stdout.write('GIT_STATUS_END\n');
}

function normalizeScopeKey(relPosix) {
  const posix = toPosixPath(relPosix);
  const clean = posix.startsWith('./') ? posix.slice(2) : posix;
  return process.platform === 'win32' ? clean.toLowerCase() : clean;
}

function loadIndexScopePaths(scratchDir) {
  const paths = new Set();
  const indexPath = join(scratchDir, 'repo-index.txt');

  if (!existsSync(indexPath) || !statSync(indexPath).isFile()) {
    return paths;
  }

  const lines = readFileSync(indexPath, 'utf8').split('\n');

  for (const rawLine of lines) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

    if (line.startsWith('true | ') || line.startsWith('false | ')) {
      const parts = line.split(' | ');

      if (parts.length >= 4) {
        paths.add(normalizeScopeKey(parts.slice(3).join(' | ').trim()));
      }

      continue;
    }

    if (line.startsWith('## Spec Line Map (') && line.endsWith(')')) {
      const specPath = line.slice('## Spec Line Map ('.length, -1).trim();

      if (specPath.length > 0) {
        paths.add(normalizeScopeKey(specPath));
      }
    }
  }

  return paths;
}

function isAlwaysActiveRepoRule(relPosix) {
  const lower = toPosixPath(relPosix).toLowerCase();

  if (
    lower === 'agents.md' ||
    lower === 'gemini.md' ||
    lower === 'claude.md' ||
    lower === '.github/copilot-instructions.md'
  ) {
    return true;
  }

  if (lower.startsWith('.agents/rules/') || lower.startsWith('.github/instructions/')) {
    return lower.endsWith('.md');
  }

  return lower.startsWith('.github/') && lower.includes('instructions') && lower.endsWith('.md');
}

function printHeadScopeCheck(repoRoot, sinceHead, currentHead, scratchDir, planRelPosix) {
  const changed = currentHead.toLowerCase() !== sinceHead.toLowerCase();
  process.stdout.write(`HEAD_CHANGED=${changed}\n`);

  if (!changed) {
    process.stdout.write('HEAD_CHANGED_FILES=\n');
    process.stdout.write('HEAD_OVERLAPS_SCOPE=false\n');
    return;
  }

  const diffRes = runGit(['diff', '--name-only', `${sinceHead}..${currentHead}`], repoRoot, true);

  if (diffRes.status !== 0) {
    process.stdout.write('HEAD_CHANGED_FILES=UNKNOWN\n');
    process.stdout.write('HEAD_OVERLAPS_SCOPE=true\n');
    return;
  }

  const changedFiles = diffRes.stdout
    .split('\n')
    .map((line) => toPosixPath(line.trim()))
    .filter((line) => line.length > 0);

  const scopePaths = loadIndexScopePaths(scratchDir);
  scopePaths.add(normalizeScopeKey(planRelPosix));

  let overlaps = false;

  for (const rel of changedFiles) {
    const key = normalizeScopeKey(rel);
    const base = basename(rel).toLowerCase();

    if (scopePaths.has(key) || isAlwaysActiveRepoRule(rel) || SCOPE_SENSITIVE_MANIFESTS.has(base)) {
      overlaps = true;
      break;
    }
  }

  const preview =
    changedFiles.length > 20
      ? `${changedFiles.slice(0, 20).join(',')},+${changedFiles.length - 20} more`
      : changedFiles.join(',');

  process.stdout.write(`HEAD_CHANGED_FILES=${preview}\n`);
  process.stdout.write(`HEAD_OVERLAPS_SCOPE=${overlaps}\n`);
}

function parseHunkNewSpan(hunkHeader) {
  const plusIdx = hunkHeader.indexOf(' +');

  if (plusIdx === -1) {
    return null;
  }

  const idx = plusIdx + 2;
  let end = idx;

  while (end < hunkHeader.length && isAsciiDigit(hunkHeader.charCodeAt(end))) {
    end += 1;
  }

  if (end === idx) {
    return null;
  }

  const start = Number(hunkHeader.slice(idx, end));
  let count = 1;

  if (hunkHeader[end] === ',') {
    const countStart = end + 1;
    let countEnd = countStart;

    while (countEnd < hunkHeader.length && isAsciiDigit(hunkHeader.charCodeAt(countEnd))) {
      countEnd += 1;
    }

    if (countEnd > countStart) {
      count = Number(hunkHeader.slice(countStart, countEnd));
    }
  }

  return { start, end: count > 0 ? start + count - 1 : start };
}

function parseHunkNewStart(hunkHeader) {
  const span = parseHunkNewSpan(hunkHeader);
  return span ? span.start : -1;
}

function extractChangedPlanHeadings(diffOut, planText) {
  if (!diffOut) {
    return '';
  }

  const rawLines = planText.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const fence = { in: false, ch: '', len: 0 };
  const headings = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    stepCodeFence(line, fence);

    if (fence.in) {
      continue;
    }

    const parsed = parseHeading(line);

    if (parsed && (parsed.level === 2 || parsed.level === 3)) {
      const label = parsed.text.length > 60 ? `${parsed.text.slice(0, 57)}...` : parsed.text;
      headings.push({ line: i + 1, label: `L${i + 1}: ${label}` });
    }
  }

  if (headings.length === 0) {
    return '';
  }

  const hitIndices = new Set();

  for (const rawLine of diffOut.split('\n')) {
    if (!rawLine.startsWith('@@ ')) {
      continue;
    }

    const span = parseHunkNewSpan(rawLine);

    if (!span) {
      continue;
    }

    let enclosingIdx = -1;

    for (let i = 0; i < headings.length; i += 1) {
      const hLine = headings[i].line;

      if (hLine <= span.start) {
        enclosingIdx = i;
      } else if (hLine <= span.end) {
        hitIndices.add(i);
      } else {
        break;
      }
    }

    if (enclosingIdx >= 0) {
      hitIndices.add(enclosingIdx);
    }
  }

  const ordered = Array.from(hitIndices)
    .sort((a, b) => a - b)
    .map((idx) => headings[idx].label);

  if (ordered.length === 0) {
    return '';
  }

  const selected = [];
  let totalLen = 0;

  for (const item of ordered) {
    const sep = selected.length > 0 ? 2 : 0;

    if (selected.length >= 12 || (selected.length > 0 && totalLen + sep + item.length > 300)) {
      selected.push(`+${ordered.length - selected.length} more`);
      break;
    }

    selected.push(item);
    totalLen += sep + item.length;
  }

  return selected.join('; ');
}

function loadExistingSpecFromIndex(scratchDir, repoRoot) {
  const indexPath = join(scratchDir, 'repo-index.txt');

  if (!existsSync(indexPath) || !statSync(indexPath).isFile()) {
    return null;
  }

  const lines = readFileSync(indexPath, 'utf8').split('\n');

  for (const rawLine of lines) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

    if (line.startsWith('## Spec Line Map (') && line.endsWith(')')) {
      const relPosix = line.slice('## Spec Line Map ('.length, -1).trim();

      if (relPosix.length === 0) {
        return null;
      }

      const absPath = join(repoRoot, relPosix);

      if (existsSync(absPath) && statSync(absPath).isFile()) {
        return { absPath, relPosix };
      }
    }
  }

  return null;
}

function annotateDiffWithLineNumbers(diffOut) {
  if (diffOut.length === 0) {
    return '';
  }

  const lines = diffOut.split('\n');
  const out = [];
  let inHunk = false;
  let newLine = 0;

  for (const rawLine of lines) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

    if (line.startsWith('diff --git ') || line.startsWith('Binary files ')) {
      inHunk = false;
      out.push(line);
      continue;
    }

    if (line.startsWith('@@ ')) {
      newLine = parseHunkNewStart(line);
      inHunk = newLine >= 0;
      out.push(line);
      continue;
    }

    if (inHunk) {
      if (line.startsWith('+') && !line.startsWith('+++ ')) {
        out.push(`${newLine}|${line}`);
        newLine += 1;
        continue;
      }

      if (line.startsWith('-') && !line.startsWith('--- ')) {
        out.push(`-|${line}`);
        continue;
      }

      if (line.startsWith(' ')) {
        out.push(`${newLine}|${line}`);
        newLine += 1;
        continue;
      }

      if (line.startsWith('\\')) {
        out.push(line);
        continue;
      }

      inHunk = false;
    }

    out.push(line);
  }

  return out.join('\n');
}

function parseSeveritySummary(text) {
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));

  for (const line of lines) {
    const marker = '- **Severity Summary:**';
    const idx = line.indexOf(marker);

    if (idx === -1) {
      continue;
    }

    const rest = line.slice(idx + marker.length).trim();
    const parts = rest.split(',').map((p) => p.trim());
    const counts = {};

    for (const part of parts) {
      const colon = part.indexOf(':');

      if (colon === -1) {
        return null;
      }

      const key = part.slice(0, colon).trim();
      const val = Number(part.slice(colon + 1).trim());

      if (!Number.isInteger(val) || val < 0) {
        return null;
      }

      counts[key] = val;
    }

    if (
      typeof counts.Critical === 'number' &&
      typeof counts.Important === 'number' &&
      typeof counts.Medium === 'number' &&
      typeof counts.Minor === 'number'
    ) {
      return {
        critical: counts.Critical,
        important: counts.Important,
        medium: counts.Medium,
        minor: counts.Minor,
      };
    }

    return null;
  }

  return null;
}

function extractFindingsSection(text) {
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const sectionLines = [];
  let inFindings = false;

  for (const line of lines) {
    const heading = parseHeading(line);

    if (heading && heading.level === 2) {
      const lower = heading.text.toLowerCase();

      if (lower === 'findings' || lower === 'medium' || lower === 'minor' || lower === 'critical' || lower === 'important') {
        inFindings = true;
        sectionLines.push(line);
        continue;
      }

      if (inFindings) {
        inFindings = false;
      }
    } else if (inFindings) {
      sectionLines.push(line);
    }
  }

  return sectionLines;
}

function verifyCanonicalZeroFindings(text) {
  const sectionLines = extractFindingsSection(text);
  const nonEmptyBody = sectionLines.filter((l) => !l.startsWith('## ') && l.trim().length > 0);
  return nonEmptyBody.length === 1 && nonEmptyBody[0].trim() === 'None.';
}

function hasCriticalOrImportantInFindings(text) {
  const sectionLines = extractFindingsSection(text);

  for (const line of sectionLines) {
    const lower = line.trim().toLowerCase();

    if (
      lower === '### critical' ||
      lower === '### important' ||
      lower.includes('[critical]') ||
      lower.includes('[important]')
    ) {
      return true;
    }
  }

  return false;
}

function cmdSetup(args) {
  let specOverride = null;
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--spec' && i + 1 < args.length) {
      specOverride = args[i + 1];
      i += 1;
    } else {
      positional.push(args[i]);
    }
  }

  if (positional.length < 2) {
    fail('Usage: plan-ops.mjs setup <plan-path> <scratch-dir> [--spec <spec-path>]', 2);
  }

  const cwd = process.cwd();
  const repoRoot = resolveRepoRoot(cwd);
  const planAbs = isAbsolute(positional[0]) ? resolve(positional[0]) : resolve(cwd, positional[0]);
  const scratchDir = isAbsolute(positional[1]) ? resolve(positional[1]) : resolve(cwd, positional[1]);

  if (!existsSync(planAbs) || !statSync(planAbs).isFile()) {
    fail(`plan-ops setup: target plan not found: ${positional[0]}`, 2);
  }

  const planRealPosix = toPosixPath(realpathSync(planAbs));
  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const rootPrefix = process.platform === 'win32' ? `${posixRoot.toLowerCase()}/` : `${posixRoot}/`;
  const planCompare = process.platform === 'win32' ? planRealPosix.toLowerCase() : planRealPosix;
  const planRelPosix = planCompare.startsWith(rootPrefix)
    ? planRealPosix.slice(posixRoot.length + 1)
    : planRealPosix;

  const planText = readUtf8TextIfNotBinary(planAbs);

  if (planText === null) {
    fail(`plan-ops setup: target plan is binary or unreadable: ${positional[0]}`, 2);
  }

  mkdirSync(scratchDir, { recursive: true });
  const beforePath = join(scratchDir, 'iter-1-plan-before.md');
  copyFileSync(planAbs, beforePath);

  const planLines = countExactLines(planText);
  const planBytes = Buffer.byteLength(planText, 'utf8');
  const planChunks = computeSafeChunkRanges(planText);
  const planSha = sha256File(planAbs);

  const rawPlanLines = planText.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  let specResolved = null;

  if (specOverride) {
    const specAbs = isAbsolute(specOverride) ? resolve(specOverride) : resolve(cwd, specOverride);

    if (existsSync(specAbs) && statSync(specAbs).isFile()) {
      const realSpec = toPosixPath(realpathSync(specAbs));
      const cmpSpec = process.platform === 'win32' ? realSpec.toLowerCase() : realSpec;
      const relSpec = cmpSpec.startsWith(rootPrefix) ? realSpec.slice(posixRoot.length + 1) : realSpec;
      specResolved = { absPath: specAbs, relPosix: relSpec };
    }
  } else {
    specResolved = extractLinkedSpec(rawPlanLines, repoRoot, planAbs, planRelPosix);
  }

  let specInfo = null;

  if (specResolved) {
    const specText = readUtf8TextIfNotBinary(specResolved.absPath);

    if (specText !== null) {
      specInfo = {
        absPath: specResolved.absPath,
        relPosix: specResolved.relPosix,
        text: specText,
        lines: countExactLines(specText),
        bytes: Buffer.byteLength(specText, 'utf8'),
        chunks: computeSafeChunkRanges(specText),
      };
    }
  }

  const repoRules = discoverRepoRules(repoRoot);
  const { referenced: referencedRules, other: otherRules } = partitionRepoRules(
    repoRules,
    planText,
    specInfo ? specInfo.text : '',
    repoRoot,
  );
  const indexContent = buildRepoIndex(planText, planRelPosix, specInfo, repoRoot);
  const repoIndexPath = join(scratchDir, 'repo-index.txt');
  writeFileSync(repoIndexPath, indexContent, 'utf8');

  const repoIndexLines = countExactLines(indexContent);
  const repoIndexBytes = Buffer.byteLength(indexContent, 'utf8');
  const baseline = getGitBaseline(repoRoot);

  process.stdout.write(`REPO_ROOT=${toPosixPath(repoRoot)}\n`);
  process.stdout.write(`PLAN_PATH=${planRelPosix}\n`);
  process.stdout.write(`PLAN_ABS=${toPosixPath(planAbs)}\n`);
  process.stdout.write(`PLAN_LINES=${planLines}\n`);
  process.stdout.write(`PLAN_BYTES=${planBytes}\n`);
  process.stdout.write(`PLAN_CHUNKS=${planChunks}\n`);
  process.stdout.write(`PLAN_SHA256=${planSha}\n`);
  process.stdout.write(`BEFORE_SNAPSHOT=${toPosixPath(beforePath)}\n`);

  if (specInfo) {
    process.stdout.write(`SPEC_PATH=${specInfo.relPosix}\n`);
    process.stdout.write(`SPEC_ABS=${toPosixPath(specInfo.absPath)}\n`);
    process.stdout.write(`SPEC_LINES=${specInfo.lines}\n`);
    process.stdout.write(`SPEC_BYTES=${specInfo.bytes}\n`);
    process.stdout.write(`SPEC_CHUNKS=${specInfo.chunks}\n`);
  } else {
    process.stdout.write('SPEC_PATH=NONE\n');
  }

  process.stdout.write(`REPO_RULES=${repoRules.join(',')}\n`);
  process.stdout.write(`REPO_RULES_REFERENCED=${referencedRules.join(',')}\n`);
  process.stdout.write(`REPO_RULES_OTHER=${otherRules.join(',')}\n`);
  process.stdout.write(`REPO_INDEX_PATH=${toPosixPath(repoIndexPath)}\n`);
  process.stdout.write(`REPO_INDEX_LINES=${repoIndexLines}\n`);
  process.stdout.write(`REPO_INDEX_BYTES=${repoIndexBytes}\n`);
  printGitStatusBlock(baseline);
}

function cmdBaseline(args) {
  let iter = null;
  let lenses = [];
  let checkFastpath = false;
  let mergedPath = null;
  let sinceHead = null;
  let expectSha = null;
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--iter' && i + 1 < args.length) {
      iter = Number(args[i + 1]);
      i += 1;
    } else if (args[i] === '--lenses' && i + 1 < args.length) {
      lenses = args[i + 1]
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0);
      i += 1;
    } else if (args[i] === '--check-fastpath') {
      checkFastpath = true;
    } else if (args[i] === '--merged' && i + 1 < args.length) {
      mergedPath = args[i + 1];
      i += 1;
    } else if ((args[i] === '--since-head' || args[i] === '--expect-head') && i + 1 < args.length) {
      sinceHead = args[i + 1].trim();
      i += 1;
    } else if (args[i] === '--expect-sha' && i + 1 < args.length) {
      expectSha = args[i + 1].trim();
      i += 1;
    } else {
      positional.push(args[i]);
    }
  }

  if (positional.length < 2) {
    fail(
      'Usage: plan-ops.mjs baseline <plan-path> <scratch-dir> [--iter <N>] [--lenses a,b,c,d] [--check-fastpath] [--merged <path>] [--since-head <sha>] [--expect-sha <sha>]',
      2,
    );
  }

  const cwd = process.cwd();
  const repoRoot = resolveRepoRoot(cwd);
  const planAbs = isAbsolute(positional[0]) ? resolve(positional[0]) : resolve(cwd, positional[0]);
  const scratchDir = isAbsolute(positional[1]) ? resolve(positional[1]) : resolve(cwd, positional[1]);

  if (!existsSync(planAbs) || !statSync(planAbs).isFile()) {
    fail(`plan-ops baseline: target plan not found: ${positional[0]}`, 2);
  }

  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const rootPrefix = process.platform === 'win32' ? `${posixRoot.toLowerCase()}/` : `${posixRoot}/`;
  const planRealPosix = toPosixPath(realpathSync(planAbs));
  const planCompare = process.platform === 'win32' ? planRealPosix.toLowerCase() : planRealPosix;
  const planRelPosix = planCompare.startsWith(rootPrefix)
    ? planRealPosix.slice(posixRoot.length + 1)
    : planRealPosix;

  const baseline = getGitBaseline(repoRoot);
  const currentSha = sha256File(planAbs);
  process.stdout.write(`PLAN_SHA256=${currentSha}\n`);

  if (expectSha) {
    process.stdout.write(`PLAN_SHA_MATCHES=${currentSha.toUpperCase() === expectSha.toUpperCase()}\n`);
  }

  printGitStatusBlock(baseline);

  if (sinceHead) {
    printHeadScopeCheck(repoRoot, sinceHead, baseline.head, scratchDir, planRelPosix);
  }

  if (mergedPath) {
    const mergedAbs = isAbsolute(mergedPath) ? resolve(mergedPath) : resolve(cwd, mergedPath);

    if (existsSync(mergedAbs) && statSync(mergedAbs).isFile()) {
      const mergedText = readFileSync(mergedAbs, 'utf8');
      process.stdout.write(`MERGED_EXISTS=true\n`);
      process.stdout.write(`MERGED_LINES=${countExactLines(mergedText)}\n`);
      process.stdout.write(`MERGED_BYTES=${Buffer.byteLength(mergedText, 'utf8')}\n`);
    } else {
      process.stdout.write('MERGED_EXISTS=false\n');
    }
  }

  if (iter !== null && lenses.length > 0) {
    let allFastpathOk = true;
    let allZero = true;
    const notesBlocks = [];

    for (const lens of lenses) {
      const reportPath = join(scratchDir, `iter-${iter}-lens-${lens}.md`);
      const tag = lens.toUpperCase();

      if (!existsSync(reportPath) || !statSync(reportPath).isFile()) {
        process.stdout.write(`LENS_${tag}_EXISTS=false\n`);
        allFastpathOk = false;
        allZero = false;
        continue;
      }

      const text = readFileSync(reportPath, 'utf8');
      const lines = countExactLines(text);
      const bytes = Buffer.byteLength(text, 'utf8');
      const summary = parseSeveritySummary(text);

      process.stdout.write(`LENS_${tag}_EXISTS=true\n`);
      process.stdout.write(`LENS_${tag}_LINES=${lines}\n`);
      process.stdout.write(`LENS_${tag}_BYTES=${bytes}\n`);

      if (!summary) {
        process.stdout.write(`LENS_${tag}_SUMMARY=MALFORMED\n`);
        allFastpathOk = false;
        allZero = false;
        continue;
      }

      process.stdout.write(
        `LENS_${tag}_SUMMARY=C:${summary.critical},I:${summary.important},M:${summary.medium},N:${summary.minor}\n`,
      );

      if (summary.critical > 0 || summary.important > 0 || hasCriticalOrImportantInFindings(text)) {
        allFastpathOk = false;
        allZero = false;
        continue;
      }

      if (summary.medium === 0 && summary.minor === 0) {
        if (!verifyCanonicalZeroFindings(text)) {
          allFastpathOk = false;
          allZero = false;
        }
      } else {
        allZero = false;

        if (checkFastpath) {
          const findings = extractFindingsSection(text);
          notesBlocks.push({ tag, findings });
        }
      }
    }

    if (checkFastpath) {
      process.stdout.write(`FASTPATH_0_0=${allFastpathOk}\n`);
      process.stdout.write(`FASTPATH_ALL_ZERO=${allFastpathOk && allZero}\n`);

      if (allFastpathOk && !allZero && notesBlocks.length > 0) {
        process.stdout.write('FASTPATH_NOTES_START\n');

        for (const block of notesBlocks) {
          process.stdout.write(`=== Lens ${block.tag} ===\n`);

          for (const line of block.findings) {
            process.stdout.write(`${line}\n`);
          }
        }

        process.stdout.write('FASTPATH_NOTES_END\n');
      }
    }
  }
}

function cmdDiff(args) {
  let iter = null;
  let fixReportPath = null;
  let sinceHead = null;
  let specOverride = null;
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--iter' && i + 1 < args.length) {
      iter = Number(args[i + 1]);
      i += 1;
    } else if (args[i] === '--fix-report' && i + 1 < args.length) {
      fixReportPath = args[i + 1];
      i += 1;
    } else if ((args[i] === '--since-head' || args[i] === '--expect-head') && i + 1 < args.length) {
      sinceHead = args[i + 1].trim();
      i += 1;
    } else if (args[i] === '--spec' && i + 1 < args.length) {
      specOverride = args[i + 1];
      i += 1;
    } else {
      positional.push(args[i]);
    }
  }

  if (positional.length < 2 || !Number.isInteger(iter) || iter < 1) {
    fail(
      'Usage: plan-ops.mjs diff <plan-path> <scratch-dir> --iter <N> [--fix-report <path>] [--since-head <sha>] [--spec <spec-path>]',
      2,
    );
  }

  const cwd = process.cwd();
  const repoRoot = resolveRepoRoot(cwd);
  const planAbs = isAbsolute(positional[0]) ? resolve(positional[0]) : resolve(cwd, positional[0]);
  const scratchDir = isAbsolute(positional[1]) ? resolve(positional[1]) : resolve(cwd, positional[1]);
  const beforePath = join(scratchDir, `iter-${iter}-plan-before.md`);
  const diffPath = join(scratchDir, `iter-${iter}-plan.diff`);
  const nextBeforePath = join(scratchDir, `iter-${iter + 1}-plan-before.md`);

  if (!existsSync(planAbs) || !statSync(planAbs).isFile()) {
    fail(`plan-ops diff: target plan not found: ${positional[0]}`, 2);
  }

  if (!existsSync(beforePath) || !statSync(beforePath).isFile()) {
    fail(`plan-ops diff: before snapshot not found: ${beforePath}`, 2);
  }

  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const rootPrefix = process.platform === 'win32' ? `${posixRoot.toLowerCase()}/` : `${posixRoot}/`;
  const planRealPosix = toPosixPath(realpathSync(planAbs));
  const planCompare = process.platform === 'win32' ? planRealPosix.toLowerCase() : planRealPosix;
  const planRelPosix = planCompare.startsWith(rootPrefix)
    ? planRealPosix.slice(posixRoot.length + 1)
    : planRealPosix;

  const diffRes = runGit(
    ['-c', 'core.autocrlf=false', 'diff', '--no-index', '-U1', '--', beforePath, planAbs],
    repoRoot,
    true,
  );

  // git diff --no-index exits 0 (no diff) or 1 (diff exists); anything >= 2 is a real error.
  if (diffRes.status !== 0 && diffRes.status !== 1) {
    fail((diffRes.stderr || diffRes.stdout || `git diff failed with ${diffRes.status}`).trim(), 2);
  }

  const annotated = annotateDiffWithLineNumbers(diffRes.stdout);
  const diffContent = annotated.length > 0 && !annotated.endsWith('\n') ? `${annotated}\n` : annotated;
  writeFileSync(diffPath, diffContent, 'utf8');
  copyFileSync(planAbs, nextBeforePath);

  const planText = readFileSync(planAbs, 'utf8');
  const rawPlanLines = planText.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const planLines = countExactLines(planText);
  const planBytes = Buffer.byteLength(planText, 'utf8');
  const planChunks = computeSafeChunkRanges(planText);
  const diffLines = countExactLines(diffContent);
  const diffBytes = Buffer.byteLength(diffContent, 'utf8');
  const diffChunks = computeSafeChunkRanges(diffContent);
  const diffCompactForFreshReset = diffLines <= FRESH_RESET_DIFF_MAX_LINES && diffBytes <= FRESH_RESET_DIFF_MAX_BYTES;
  const diffChangedHeadings = extractChangedPlanHeadings(diffRes.stdout, planText);

  let specResolved = null;

  if (specOverride) {
    const specAbs = isAbsolute(specOverride) ? resolve(specOverride) : resolve(cwd, specOverride);

    if (existsSync(specAbs) && statSync(specAbs).isFile()) {
      const realSpec = toPosixPath(realpathSync(specAbs));
      const cmpSpec = process.platform === 'win32' ? realSpec.toLowerCase() : realSpec;
      const relSpec = cmpSpec.startsWith(rootPrefix) ? realSpec.slice(posixRoot.length + 1) : realSpec;
      specResolved = { absPath: specAbs, relPosix: relSpec };
    }
  } else {
    specResolved =
      loadExistingSpecFromIndex(scratchDir, repoRoot) ||
      extractLinkedSpec(rawPlanLines, repoRoot, planAbs, planRelPosix);
  }

  let specInfo = null;

  if (specResolved) {
    const specText = readUtf8TextIfNotBinary(specResolved.absPath);

    if (specText !== null) {
      specInfo = {
        absPath: specResolved.absPath,
        relPosix: specResolved.relPosix,
        text: specText,
        lines: countExactLines(specText),
        bytes: Buffer.byteLength(specText, 'utf8'),
        chunks: computeSafeChunkRanges(specText),
      };
    }
  }

  const refreshedIndexContent = buildRepoIndex(planText, planRelPosix, specInfo, repoRoot);
  const repoIndexPath = join(scratchDir, 'repo-index.txt');
  writeFileSync(repoIndexPath, refreshedIndexContent, 'utf8');
  const repoIndexLines = countExactLines(refreshedIndexContent);
  const repoIndexBytes = Buffer.byteLength(refreshedIndexContent, 'utf8');
  const baseline = getGitBaseline(repoRoot);

  process.stdout.write(`PLAN_SHA256=${sha256File(planAbs)}\n`);
  process.stdout.write(`PLAN_LINES=${planLines}\n`);
  process.stdout.write(`PLAN_BYTES=${planBytes}\n`);
  process.stdout.write(`PLAN_CHUNKS=${planChunks}\n`);
  process.stdout.write(`DIFF_PATH=${toPosixPath(diffPath)}\n`);
  process.stdout.write(`DIFF_LINES=${diffLines}\n`);
  process.stdout.write(`DIFF_BYTES=${diffBytes}\n`);
  process.stdout.write(`DIFF_CHUNKS=${diffChunks}\n`);
  process.stdout.write(`DIFF_COMPACT_FOR_FRESH_RESET=${diffCompactForFreshReset}\n`);
  process.stdout.write(`DIFF_CHANGED_HEADINGS=${diffChangedHeadings}\n`);
  process.stdout.write(`NEXT_BEFORE_SNAPSHOT=${toPosixPath(nextBeforePath)}\n`);
  process.stdout.write(`REPO_INDEX_PATH=${toPosixPath(repoIndexPath)}\n`);
  process.stdout.write(`REPO_INDEX_LINES=${repoIndexLines}\n`);
  process.stdout.write(`REPO_INDEX_BYTES=${repoIndexBytes}\n`);
  process.stdout.write('REPO_INDEX_REFRESHED=true\n');

  if (fixReportPath) {
    const reportAbs = isAbsolute(fixReportPath) ? resolve(fixReportPath) : resolve(cwd, fixReportPath);

    if (existsSync(reportAbs) && statSync(reportAbs).isFile()) {
      const reportText = readFileSync(reportAbs, 'utf8');
      process.stdout.write('FIX_REPORT_EXISTS=true\n');
      process.stdout.write(`FIX_REPORT_LINES=${countExactLines(reportText)}\n`);
      process.stdout.write(`FIX_REPORT_BYTES=${Buffer.byteLength(reportText, 'utf8')}\n`);
    } else {
      process.stdout.write('FIX_REPORT_EXISTS=false\n');
    }
  }

  printGitStatusBlock(baseline);

  if (sinceHead) {
    printHeadScopeCheck(repoRoot, sinceHead, baseline.head, scratchDir, planRelPosix);
  }

  if (diffLines <= INLINE_DIFF_MAX_LINES && diffBytes <= INLINE_DIFF_MAX_BYTES) {
    process.stdout.write('DIFF_INLINED=true\n');
    process.stdout.write('DIFF_BODY_START\n');

    if (diffContent.length > 0) {
      process.stdout.write(diffContent);
    }

    process.stdout.write('DIFF_BODY_END\n');
  } else {
    const statRes = runGit(
      ['-c', 'core.autocrlf=false', 'diff', '--no-index', '--stat', '--', beforePath, planAbs],
      repoRoot,
      true,
    );
    process.stdout.write('DIFF_INLINED=false\n');
    process.stdout.write('DIFF_STAT_START\n');

    if (statRes.stdout.trim().length > 0) {
      process.stdout.write(`${statRes.stdout.trimEnd()}\n`);
    }

    process.stdout.write('DIFF_STAT_END\n');
  }
}

const [, , command, ...rest] = process.argv;

switch (command) {
  case 'setup':
    cmdSetup(rest);
    break;
  case 'baseline':
    cmdBaseline(rest);
    break;
  case 'diff':
    cmdDiff(rest);
    break;
  default:
    fail('Usage: plan-ops.mjs <setup|baseline|diff> ...', 2);
}

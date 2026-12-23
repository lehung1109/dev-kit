#!/usr/bin/env node
/**
 * Cross-platform Node.js helper for /dev-kit:swarm-sdd.
 * Replaces superpowers' bash SDD scripts (sdd-workspace, task-brief, review-package)
 * so Windows Sandbox runs never fail on Git Bash / MSYS2 NtCreateDirectoryObject.
 */

import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';

function fail(message, code = 2) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function toPosixPath(p) {
  return p.replaceAll('\\', '/');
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
    fail('sdd-ops: not inside a git repository', 2);
  }

  return realpathSync(res.stdout.trim());
}

function detectIsWorktree(repoRoot) {
  const gitDirRes = runGit(['rev-parse', '--git-dir'], repoRoot, true);
  const commonDirRes = runGit(['rev-parse', '--git-common-dir'], repoRoot, true);

  if (gitDirRes.status !== 0 || commonDirRes.status !== 0) {
    return false;
  }

  const resolveGitPath = (raw) => {
    const abs = resolve(repoRoot, raw.trim());
    return existsSync(abs) ? realpathSync(abs) : abs;
  };

  const gitDir = toPosixPath(resolveGitPath(gitDirRes.stdout));
  const commonDir = toPosixPath(resolveGitPath(commonDirRes.stdout));

  if (process.platform === 'win32') {
    return gitDir.toLowerCase() !== commonDir.toLowerCase();
  }

  return gitDir !== commonDir;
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

const ROOT_CONFIG_EXACT = new Set([
  'package.json',
  'tsconfig.json',
  'biome.json',
  'biome.jsonc',
  '.editorconfig',
  '.prettierrc',
  '.prettierrc.json',
  '.prettierrc.js',
  '.prettierrc.cjs',
  '.prettierrc.mjs',
  'pyproject.toml',
  'Cargo.toml',
  'go.mod',
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
]);

const ROOT_CONFIG_PREFIXES = [
  'eslint.config.',
  '.eslintrc',
  'vitest.config.',
  'jest.config.',
  'playwright.config.',
  'next.config.',
  'vite.config.',
];

function detectConfigFiles(repoRoot, extraSubdirs = []) {
  const foundSet = new Set();
  const scanDir = (dirAbs, relPrefix) => {
    if (!existsSync(dirAbs) || !statSync(dirAbs).isDirectory()) {
      return;
    }

    for (const entry of readdirSync(dirAbs, { withFileTypes: true })) {
      if (!entry.isFile()) {
        continue;
      }

      const name = entry.name;

      if (ROOT_CONFIG_EXACT.has(name) || ROOT_CONFIG_PREFIXES.some((prefix) => name.startsWith(prefix))) {
        foundSet.add(relPrefix ? `${relPrefix}/${name}` : name);
      }
    }
  };

  scanDir(repoRoot, '');

  for (const subDir of extraSubdirs) {
    if (!subDir || subDir.includes('/') || subDir.includes('..') || subDir.startsWith('.')) {
      continue;
    }

    scanDir(join(repoRoot, subDir), subDir);
  }

  const copilotInstructions = join(repoRoot, '.github', 'copilot-instructions.md');

  if (existsSync(copilotInstructions) && statSync(copilotInstructions).isFile()) {
    foundSet.add('.github/copilot-instructions.md');
  }

  for (const relDir of ['.agents/rules', '.github/instructions']) {
    const dirAbs = join(repoRoot, relDir);

    if (!existsSync(dirAbs) || !statSync(dirAbs).isDirectory()) {
      continue;
    }

    for (const entry of readdirSync(dirAbs, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        foundSet.add(`${relDir}/${entry.name}`);
      }
    }
  }

  return Array.from(foundSet).sort();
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
    } else if (code !== 45 && code !== 76 && code !== 108) {
      // Allow '-', 'L', 'l' in line ranges like :10-40 or :L10-L40
      return token;
    }
  }

  return hasDigit ? token.slice(0, colonIdx) : token;
}

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.ico',
  '.avif',
  '.heic',
  '.heif',
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.avi',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
  '.pdf',
  '.zip',
  '.tar',
  '.gz',
  '.7z',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.wasm',
  '.sqlite',
  '.db',
  '.psd',
  '.ai',
]);

const DEFAULT_CHUNK_MAX_LINES = 800;
const DEFAULT_CHUNK_MAX_BYTES = 40960;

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

function parseDirtyPaths(statusOut, limit = 10) {
  const paths = [];

  for (const rawLine of statusOut.split(/\r?\n/)) {
    if (rawLine.length <= 3) {
      continue;
    }

    let entry = rawLine.slice(3).trim();
    const renameArrow = entry.indexOf(' -> ');

    if (renameArrow !== -1) {
      entry = entry.slice(renameArrow + 4).trim();
    }

    if (entry.startsWith('"') && entry.endsWith('"') && entry.length >= 2) {
      entry = entry.slice(1, -1);
    }

    if (entry.length > 0) {
      paths.push(toPosixPath(entry));
    }

    if (paths.length >= limit) {
      break;
    }
  }

  return paths;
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

  return decoded;
}

function resolveCandidateRepoFile(rawToken, repoRoot, posixRoot, rootPrefix, baseDir = null) {
  const token = rawToken.trim();

  if (token.length === 0 || token.length > 320 || token.includes('*') || token.startsWith('-')) {
    return null;
  }

  const fromFileUri = token.toLowerCase().startsWith('file://');

  if (!fromFileUri && (token.includes(' ') || token.includes('://') || token.startsWith('/'))) {
    return null;
  }

  const rawPath = fromFileUri ? parseFileUri(token) : token;

  if (!rawPath || rawPath.length === 0) {
    return null;
  }

  const hashIdx = rawPath.indexOf('#');
  const withoutAnchor = hashIdx > 0 ? rawPath.slice(0, hashIdx) : rawPath;
  const stripped = stripTrailingLineRange(withoutAnchor.replaceAll('\\', '/'));
  const isParentRelative = !fromFileUri && stripped.startsWith('../');

  if (stripped.includes('..') && (!baseDir || !isParentRelative)) {
    return null;
  }

  const cleaned = !fromFileUri && stripped.startsWith('./') ? stripped.slice(2) : stripped;

  if (!cleaned.includes('/') && !cleaned.includes('.')) {
    return null;
  }

  const candidateAbs =
    fromFileUri || isAbsolute(cleaned) || isWindowsDrivePath(cleaned)
      ? resolve(cleaned)
      : baseDir && (isParentRelative || stripped.startsWith('./'))
        ? resolve(baseDir, stripped)
        : resolve(repoRoot, cleaned);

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

    tokens.push(line.slice(open + 1, close).trim());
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

function extractSpecSections(specText, specLines) {
  const rawLines = specText.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const fence = { in: false, ch: '', len: 0, line: 0, hidden: false };
  const headings = [];

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const lineNo = idx + 1;
    const line = rawLines[idx];
    stepCodeFence(line, fence, lineNo);

    if (fence.in) {
      continue;
    }

    const heading = parseHeading(line);

    if (heading && (heading.level === 2 || heading.level === 3)) {
      headings.push({ level: heading.level, title: heading.text.trim(), startLine: lineNo });
    }
  }

  const selected = headings.length > 30 ? headings.filter((h) => h.level === 2) : headings;
  const entries = [];

  for (let i = 0; i < selected.length && entries.length < 30; i += 1) {
    const curr = selected[i];
    let endLine = specLines;

    for (let j = i + 1; j < selected.length; j += 1) {
      if (selected[j].level <= curr.level) {
        endLine = selected[j].startLine - 1;
        break;
      }
    }

    const cleanTitle = curr.title.replaceAll('|', '/').trim();
    const label = cleanTitle.length > 48 ? `${cleanTitle.slice(0, 45)}...` : cleanTitle;
    entries.push(`${label}:${curr.startLine}-${endLine}`);
  }

  return entries.join('|');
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

function extractLinkedSpecMetadata(rawLines, repoRoot, planAbs, planId) {
  const fence = { in: false, ch: '', len: 0, line: 0, hidden: false };
  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const rootPrefix = process.platform === 'win32' ? `${posixRoot.toLowerCase()}/` : `${posixRoot}/`;
  const planCompare = process.platform === 'win32' ? planId.toLowerCase() : planId;
  const planDir = dirname(planAbs);
  const seen = new Set();
  let preferred = null;
  let fallback = null;

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const line = rawLines[idx];
    stepCodeFence(line, fence, idx + 1);

    if (fence.in) {
      continue;
    }

    if (parseTaskHeadingId(line) !== '') {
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

  const chosen = preferred || fallback;

  if (!chosen) {
    return null;
  }

  const specText = readUtf8TextIfNotBinary(chosen.absPath);

  if (specText === null) {
    return null;
  }

  const specLines = countExactLines(specText);
  const specBytes = Buffer.byteLength(specText, 'utf8');
  const specChunks = computeSafeChunkRanges(specText);
  const specSections = extractSpecSections(specText, specLines);

  return {
    specPath: chosen.relPosix,
    specLines,
    specBytes,
    specChunks,
    specSections,
  };
}

function parseHunkNewStart(hunkHeader) {
  const plusIdx = hunkHeader.indexOf(' +');

  if (plusIdx === -1) {
    return -1;
  }

  let idx = plusIdx + 2;
  let end = idx;

  while (end < hunkHeader.length && isAsciiDigit(hunkHeader.charCodeAt(end))) {
    end += 1;
  }

  if (end === idx) {
    return -1;
  }

  return Number(hunkHeader.slice(idx, end));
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

function extractPlanFileLines(rawLines, repoRoot) {
  const fence = { in: false, ch: '', len: 0, line: 0, hidden: false };
  const seen = new Set();
  const results = [];
  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const rootPrefix = process.platform === 'win32' ? `${posixRoot.toLowerCase()}/` : `${posixRoot}/`;

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const line = rawLines[idx];
    stepCodeFence(line, fence, idx + 1);

    if (fence.in) {
      continue;
    }

    for (const rawToken of collectLinePathTokens(line)) {
      const resolved = resolveCandidateRepoFile(rawToken, repoRoot, posixRoot, rootPrefix);

      if (!resolved) {
        continue;
      }

      const key = process.platform === 'win32' ? resolved.relPosix.toLowerCase() : resolved.relPosix;

      if (seen.has(key)) {
        continue;
      }

      const text = readUtf8TextIfNotBinary(resolved.absPath);

      if (text === null) {
        continue;
      }

      seen.add(key);
      const lineCount = countExactLines(text);
      results.push(`${resolved.relPosix}:${lineCount}`);

      if (results.length >= 60) {
        return results;
      }
    }
  }

  return results;
}

/**
 * Normalize a plan path (even if the plan file or its parent directory was deleted)
 * by resolving the deepest existing ancestor via realpathSync, then re-attaching
 * the remaining lexical segments.
 */
function normalizePlanPath(planArg, cwd) {
  const abs = isAbsolute(planArg) ? resolve(planArg) : resolve(cwd, planArg);
  const missingSegments = [];
  let probe = abs;

  while (!existsSync(probe)) {
    const parent = dirname(probe);

    if (parent === probe) {
      fail(`no such plan file: ${planArg}`, 2);
    }

    missingSegments.unshift(basename(probe));
    probe = parent;
  }

  const realAncestor = realpathSync(probe);
  return missingSegments.length > 0 ? join(realAncestor, ...missingSegments) : realAncestor;
}

function computePlanId(planAbs, repoRoot) {
  const posixPlan = toPosixPath(planAbs);
  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const isWin = process.platform === 'win32';
  const comparePlan = isWin ? posixPlan.toLowerCase() : posixPlan;
  const compareRoot = isWin ? posixRoot.toLowerCase() : posixRoot;

  if (comparePlan.startsWith(`${compareRoot}/`)) {
    return posixPlan.slice(posixRoot.length + 1);
  }

  return posixPlan;
}

function readMarker(markerPath) {
  return readFileSync(markerPath, 'utf8').replace(/\r?\n$/, '');
}

function findClaimedWorkspace(baseDir, slug, parentName, planId) {
  const candidates = [join(baseDir, slug), join(baseDir, `${slug}-${parentName}`)];

  for (let i = 2; i <= 100; i += 1) {
    candidates.push(join(baseDir, `${slug}-${parentName}-${i}`));
  }

  for (const cand of candidates) {
    const marker = join(cand, 'plan-path');

    if (existsSync(marker) && statSync(marker).isFile() && readMarker(marker) === planId) {
      return cand;
    }
  }

  return null;
}

function claimWorkspaceCandidate(cand, planId) {
  if (existsSync(cand) && !statSync(cand).isDirectory()) {
    return false;
  }

  mkdirSync(cand, { recursive: true });
  const marker = join(cand, 'plan-path');

  if (existsSync(marker)) {
    return statSync(marker).isFile() && readMarker(marker) === planId;
  }

  try {
    writeFileSync(marker, `${planId}\n`, { encoding: 'utf8', flag: 'wx' });
    return true;
  } catch {
    return existsSync(marker) && statSync(marker).isFile() && readMarker(marker) === planId;
  }
}

function resolveWorkspace(planArg, cwd, { create = true } = {}) {
  if (existsSync(planArg) && !statSync(planArg).isFile()) {
    fail(`no such plan file: ${planArg}`, 2);
  }

  const planAbs = normalizePlanPath(planArg, cwd);
  const fileName = basename(planAbs);
  const slug = fileName.endsWith('.md') ? fileName.slice(0, -3) : fileName;

  if (!slug || slug === '.' || slug === '..') {
    fail(`cannot derive a workspace name from: ${planArg}`, 2);
  }

  const repoRoot = resolveRepoRoot(cwd);
  const baseDir = join(repoRoot, '.superpowers', 'sdd');
  const planId = computePlanId(planAbs, repoRoot);
  const parentName = basename(dirname(planAbs));

  if (!existsSync(planAbs)) {
    const claimed = existsSync(baseDir)
      ? findClaimedWorkspace(baseDir, slug, parentName, planId)
      : null;

    if (claimed) {
      return { workspace: claimed, repoRoot, planAbs, planExists: false };
    }

    fail(`no such plan file: ${planArg}`, 2);
  }

  if (!create) {
    const claimed = existsSync(baseDir)
      ? findClaimedWorkspace(baseDir, slug, parentName, planId)
      : null;
    return { workspace: claimed, repoRoot, planAbs, planExists: true };
  }

  mkdirSync(baseDir, { recursive: true });
  const gitignorePath = join(baseDir, '.gitignore');

  if (!existsSync(gitignorePath)) {
    try {
      writeFileSync(gitignorePath, '*\n', { encoding: 'utf8', flag: 'wx' });
    } catch {
      // Another process created .gitignore concurrently; preserve it.
    }
  }

  const candidates = [join(baseDir, slug), join(baseDir, `${slug}-${parentName}`)];

  for (let i = 2; i <= 100; i += 1) {
    candidates.push(join(baseDir, `${slug}-${parentName}-${i}`));
  }

  for (const cand of candidates) {
    if (claimWorkspaceCandidate(cand, planId)) {
      return { workspace: cand, repoRoot, planAbs, planExists: true };
    }
  }

  fail(`sdd-ops: exceeded 100 workspace candidates for ${slug}`, 2);
}

// --- Markdown plan parser (linear-time, non-regex structural checks) ---

function countLeadingChar(str, ch) {
  let i = 0;

  while (i < str.length && str.charCodeAt(i) === ch.charCodeAt(0)) {
    i += 1;
  }

  return i;
}

function isAsciiLetter(code) {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isAsciiDigit(code) {
  return code >= 48 && code <= 57;
}

function isWhitespaceChar(code) {
  return code === 32 || code === 9;
}

function parseHeading(line) {
  const level = countLeadingChar(line, '#');

  if (level === 0 || level >= line.length || !isWhitespaceChar(line.charCodeAt(level))) {
    return null;
  }

  let idx = level;

  while (idx < line.length && isWhitespaceChar(line.charCodeAt(idx))) {
    idx += 1;
  }

  const text = line.slice(idx);

  if (text.length === 0) {
    return null;
  }

  return { level, text };
}

function parseTaskHeadingId(line) {
  const heading = parseHeading(line);

  if (!heading || !heading.text.startsWith('Task')) {
    return '';
  }

  if (heading.text.length <= 4 || !isWhitespaceChar(heading.text.charCodeAt(4))) {
    return '';
  }

  let idx = 4;

  while (idx < heading.text.length && isWhitespaceChar(heading.text.charCodeAt(idx))) {
    idx += 1;
  }

  // Match dot-separated alphanumeric segments (`3`, `6b`, `A1`, `2.1`) containing at least one digit.
  let end = idx;
  let hasDigit = false;
  let prevWasDot = true;

  while (end < heading.text.length) {
    const code = heading.text.charCodeAt(end);

    if (isAsciiDigit(code)) {
      hasDigit = true;
      prevWasDot = false;
      end += 1;
    } else if (isAsciiLetter(code)) {
      prevWasDot = false;
      end += 1;
    } else if (code === 46 && !prevWasDot) {
      prevWasDot = true;
      end += 1;
    } else {
      break;
    }
  }

  if (prevWasDot && end > idx) {
    end -= 1;
  }

  if (end === idx) {
    return '';
  }

  if (!hasDigit) {
    // Allow a single uppercase letter task ID (e.g., `Task R:`, `Task R (Wave 2R):`, `Task A —`)
    // when immediately terminated by end-of-line or a task-heading delimiter.
    const isSingleUpper = end === idx + 1 && heading.text.charCodeAt(idx) >= 65 && heading.text.charCodeAt(idx) <= 90;

    if (!isSingleUpper) {
      return '';
    }

    let next = end;

    while (next < heading.text.length && isWhitespaceChar(heading.text.charCodeAt(next))) {
      next += 1;
    }

    if (next < heading.text.length) {
      const ch = heading.text[next];

      if (ch !== ':' && ch !== '(' && ch !== '-' && ch !== '–' && ch !== '—') {
        return '';
      }
    }
  }

  return heading.text.slice(idx, end);
}

function isTaskShapedHeading(line) {
  const heading = parseHeading(line);

  if (!heading) {
    return false;
  }

  let idx = 0;

  while (idx < heading.text.length && !isWhitespaceChar(heading.text.charCodeAt(idx))) {
    idx += 1;
  }

  while (idx < heading.text.length && isWhitespaceChar(heading.text.charCodeAt(idx))) {
    idx += 1;
  }

  if (idx >= heading.text.length) {
    return false;
  }

  let end = idx;
  let hasDigit = false;

  while (end < heading.text.length) {
    const code = heading.text.charCodeAt(end);

    if (isAsciiDigit(code)) {
      hasDigit = true;
      end += 1;
    } else if (isAsciiLetter(code) || code === 46) {
      end += 1;
    } else {
      break;
    }
  }

  return hasDigit && end > idx;
}

const PHASE_PREFIXES = [
  'Chunk',
  'Phase',
  'Wave',
  'Stage',
  'Part',
  'Milestone',
  'Batch',
  'Group',
];

function isPhaseIntroHeading(line) {
  const heading = parseHeading(line);

  // Never treat the top-level H1 document title (e.g., `# Phase 2: ...`) as a phase-intro boundary,
  // or the entire plan header (Global Constraints + Contract Map) would be dropped from every brief.
  if (!heading || heading.level < 2) {
    return false;
  }

  for (const prefix of PHASE_PREFIXES) {
    if (!heading.text.startsWith(prefix)) {
      continue;
    }

    const rest = heading.text.slice(prefix.length);

    if (rest.length === 0) {
      continue;
    }

    let i = 0;

    while (i < rest.length && isWhitespaceChar(rest.charCodeAt(i))) {
      i += 1;
    }

    if (i >= rest.length) {
      continue;
    }

    const ch = rest[i];

    if (ch === ':' || ch === '—' || ch === '–' || ch === '-') {
      return true;
    }

    if (i > 0 && (isAsciiDigit(rest.charCodeAt(i)) || isAsciiLetter(rest.charCodeAt(i)))) {
      return true;
    }
  }

  return false;
}

function stepCodeFence(line, fence, lineNo) {
  const lead = countLeadingChar(line, ' ');

  if (!fence.in) {
    if (lead <= 3) {
      const rest = line.slice(lead);

      if (rest.startsWith('```')) {
        const len = countLeadingChar(rest, '`');
        const info = rest.slice(len);

        if (!info.includes('`')) {
          fence.in = true;
          fence.ch = '`';
          fence.len = len;
          fence.line = lineNo;
          fence.hidden = false;
        }
      } else if (rest.startsWith('~~~')) {
        const len = countLeadingChar(rest, '~');
        fence.in = true;
        fence.ch = '~';
        fence.len = len;
        fence.line = lineNo;
        fence.hidden = false;
      }
    }
  } else if (lead <= 3) {
    const rest = line.slice(lead);
    const len = countLeadingChar(rest, fence.ch);

    if (len >= fence.len && rest.slice(len).trim() === '') {
      fence.in = false;
    }
  }

  if (fence.in && parseTaskHeadingId(line) !== '') {
    fence.hidden = true;
  }
}

function isHorizontalRule(line) {
  const trimmed = line.trimEnd();
  return trimmed === '---';
}

function parsePlan(planText) {
  const rawLines = planText.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));

  // Pass 1: find all top-level (non-subtask) task IDs and the last task heading line.
  const fence1 = { in: false, ch: '', len: 0, line: 0, hidden: false };
  let lastTaskLine = 0;
  const topLevelTaskIds = [];
  let currentTopId = '';
  let currentTopLevel = 0;

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const lineNo = idx + 1;
    const line = rawLines[idx];
    stepCodeFence(line, fence1, lineNo);

    if (!fence1.in) {
      const tid = parseTaskHeadingId(line);

      if (tid !== '') {
        lastTaskLine = lineNo;
        const hlevel = countLeadingChar(line, '#');
        const isSubtask =
          currentTopId !== '' &&
          hlevel > currentTopLevel &&
          tid.startsWith(currentTopId) &&
          tid.length > currentTopId.length &&
          (isAsciiLetter(tid.charCodeAt(currentTopId.length)) ||
            tid.charCodeAt(currentTopId.length) === 46);

        if (!isSubtask) {
          if (!topLevelTaskIds.includes(tid)) {
            topLevelTaskIds.push(tid);
          }

          currentTopId = tid;
          currentTopLevel = hlevel;
        }
      }
    }
  }

  return { rawLines, lastTaskLine, topLevelTaskIds };
}

function extractTaskBrief(parsed, planLabel, taskId) {
  const { rawLines, lastTaskLine } = parsed;
  const fence = { in: false, ch: '', len: 0, line: 0, hidden: false };
  const pre = [];
  const out = [];
  const warnings = [];
  const shaped = [];

  let seenTask = false;
  let tasksCount = 0;
  let inTask = false;
  let taskLevel = 0;
  let taskStartLine = 0;
  let preambleEmitted = false;
  let inPhaseIntro = false;
  let inWorkerQuote = false;
  let skippedWorkerQuote = false;
  let stoppedAtFooter = false;
  let closingHeading = '';
  let found = false;

  const emitPreamble = () => {
    let start = 0;

    while (start < pre.length && pre[start].trim() === '') {
      start += 1;
    }

    let end = pre.length - 1;

    while (end >= start && (pre[end].trim() === '' || isHorizontalRule(pre[end]))) {
      end -= 1;
    }

    if (start <= end) {
      out.push(
        '> **From the plan header.** Its Global Constraints bind this task. The',
        '> rest is context for the whole plan, not work for this task: your',
        `> requirements are the Task ${taskId} section after the line of dashes.`,
        '',
      );

      for (let i = start; i <= end; i += 1) {
        out.push(pre[i]);
      }

      out.push('', '---', '');
    }
  };

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const lineNo = idx + 1;
    const line = rawLines[idx];
    stepCodeFence(line, fence, lineNo);

    if (!fence.in) {
      const tid = parseTaskHeadingId(line);

      if (tid !== '') {
        seenTask = true;
        tasksCount += 1;
        const hlevel = countLeadingChar(line, '#');
        const isSubtask =
          inTask &&
          hlevel > taskLevel &&
          tid.startsWith(taskId) &&
          tid.length > taskId.length &&
          (isAsciiLetter(tid.charCodeAt(taskId.length)) ||
            tid.charCodeAt(taskId.length) === 46);

        if (!isSubtask) {
          inTask = tid === taskId;
          taskLevel = hlevel;

          if (inTask) {
            taskStartLine = lineNo;

            if (!preambleEmitted) {
              emitPreamble();
              preambleEmitted = true;
            }
          }
        }
      } else {
        if (shaped.length < 5 && isTaskShapedHeading(line)) {
          shaped.push(line);
        }

        if (inTask && (taskStartLine === lastTaskLine || lineNo > lastTaskLine)) {
          const heading = parseHeading(line);

          if (heading && heading.level <= taskLevel) {
            closingHeading = line;
            warnings.push(
              `task-brief: Task ${taskId} is the plan's last task; its brief ends before the plan-level heading "${line}", and the plan from that heading on is in no brief`,
            );
            inTask = false;
            stoppedAtFooter = true;
          }
        }
      }
    }

    if (!seenTask) {
      if (!fence.in && isPhaseIntroHeading(line)) {
        inPhaseIntro = true;
      }

      if (!inPhaseIntro) {
        if (!fence.in && line.startsWith('>') && line.slice(1).trimStart().startsWith('**For agentic workers:**')) {
          inWorkerQuote = true;
          skippedWorkerQuote = true;
          continue;
        }

        if (inWorkerQuote) {
          if (!fence.in && line.startsWith('>')) {
            continue;
          }

          inWorkerQuote = false;

          if (
            line.trim() === '' &&
            skippedWorkerQuote &&
            (pre.length === 0 || pre[pre.length - 1].trim() === '')
          ) {
            skippedWorkerQuote = false;
            continue;
          }
        }

        skippedWorkerQuote = false;
        pre.push(line);
      }

      continue;
    }

    if (inTask) {
      out.push(line);
      found = true;
    }
  }

  const fenceLoc = `the code fence opened at line ${fence.line} of ${planLabel} never closes`;

  if (fence.in && fence.hidden && (inTask || stoppedAtFooter || !found)) {
    const msg = `task-brief: ${fenceLoc}, so no Task heading after it can be seen; close that fence in the plan and rerun`;

    if (inTask || stoppedAtFooter) {
      fail(msg, 4);
    }

    warnings.push(msg);
  } else if (fence.in && inTask) {
    warnings.push(`task-brief: warning: ${fenceLoc}; it hides no Task heading, so this brief is complete`);
  }

  if (tasksCount === 0 && shaped.length > 0 && !(fence.in && fence.hidden)) {
    warnings.push(
      'task-brief: no task headings found. Task headings must use the English word "Task" ("### Task 1: ..."), even when the rest of the plan is in another language. Headings shaped like tasks:',
      ...shaped.map((h) => `  ${h}`),
    );
  }

  return { content: out.length > 0 ? `${out.join('\n')}\n` : '', lines: out.length, warnings, closingHeading, found };
}

function writeAtomic(targetPath, content) {
  if (existsSync(targetPath)) {
    const st = lstatSync(targetPath);

    if (st.isDirectory()) {
      fail(`sdd-ops: output path is a directory: ${targetPath}`, 2);
    }

    if (st.isSymbolicLink() || !st.isFile()) {
      fail(`sdd-ops: output path is a symlink or special file: ${targetPath}`, 2);
    }
  }

  const outDir = dirname(targetPath);

  if (!existsSync(outDir) || !statSync(outDir).isDirectory()) {
    fail(`sdd-ops: output directory does not exist: ${outDir}`, 2);
  }

  const tmpPath = join(outDir, `.sdd-ops.${process.pid}.${Date.now()}.tmp`);

  try {
    writeFileSync(tmpPath, content, 'utf8');
    renameSync(tmpPath, targetPath);
  } catch (err) {
    if (existsSync(tmpPath)) {
      try {
        unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure on error path.
      }
    }

    throw err;
  }
}

// --- Subcommands ---

function cmdWorkspace(planArg, cwd) {
  const { workspace } = resolveWorkspace(planArg, cwd);
  process.stdout.write(`${toPosixPath(workspace)}\n`);
}

function extractTouchedFileLines(repoRoot, baseFull, headFull, limit = 25) {
  const nameOut = runGit(['diff', '--name-only', `${baseFull}..${headFull}`], repoRoot).stdout;
  const posixRoot = toPosixPath(repoRoot).replace(/\/+$/, '');
  const rootPrefix = process.platform === 'win32' ? `${posixRoot.toLowerCase()}/` : `${posixRoot}/`;
  const results = [];

  for (const rawLine of nameOut.split(/\r?\n/)) {
    const rel = rawLine.trim();

    if (!rel) {
      continue;
    }

    const resolved = resolveCandidateRepoFile(rel, repoRoot, posixRoot, rootPrefix);

    if (!resolved) {
      continue;
    }

    const text = readUtf8TextIfNotBinary(resolved.absPath);

    if (text === null) {
      continue;
    }

    results.push(`${resolved.relPosix}:${countExactLines(text)}`);

    if (results.length >= limit) {
      break;
    }
  }

  return results;
}

function cmdSetup(planArg, cwd) {
  const { workspace, repoRoot, planAbs, planExists } = resolveWorkspace(planArg, cwd);

  if (!planExists) {
    fail(`no such plan file: ${planArg}`, 2);
  }

  const branch = runGit(['branch', '--show-current'], repoRoot).stdout.trim();
  const head = runGit(['rev-parse', 'HEAD'], repoRoot).stdout.trim();
  const shortHead = runGit(['rev-parse', '--short', 'HEAD'], repoRoot).stdout.trim();
  const statusOut = runGit(['status', '--porcelain'], repoRoot).stdout;
  const dirtyCount = statusOut.split(/\r?\n/).filter((l) => l.length > 0).length;
  const dirtyFiles = dirtyCount > 0 ? parseDirtyPaths(statusOut, 10) : [];
  const isWorktree = detectIsWorktree(repoRoot);

  const progressExists = existsSync(join(workspace, 'progress.md'));
  const conventionsExists = existsSync(join(workspace, 'project-conventions.md'));

  const planText = readFileSync(planAbs, 'utf8');
  const planLines = countExactLines(planText);
  const planBytes = Buffer.byteLength(planText, 'utf8');
  const planChunks = computeSafeChunkRanges(planText);
  const parsed = parsePlan(planText);
  const planId = computePlanId(planAbs, repoRoot);
  const fileLines = extractPlanFileLines(parsed.rawLines, repoRoot);
  const referencedTopDirs = Array.from(
    new Set(
      fileLines
        .map((entry) => entry.slice(0, entry.lastIndexOf(':')))
        .filter((p) => p.includes('/'))
        .map((p) => p.slice(0, p.indexOf('/'))),
    ),
  );
  const configFiles = detectConfigFiles(repoRoot, referencedTopDirs);
  const linkedSpec = extractLinkedSpecMetadata(parsed.rawLines, repoRoot, planAbs, planId);

  if (parsed.topLevelTaskIds.length === 0) {
    fail(`sdd-ops: no Task headings found in ${planArg}`, 3);
  }

  const briefLines = [];
  let closingHeading = '';

  for (const tid of parsed.topLevelTaskIds) {
    const result = extractTaskBrief(parsed, planArg, tid);

    for (const w of result.warnings) {
      process.stderr.write(`${w}\n`);
    }

    if (!result.found || result.content.length === 0) {
      fail(`task ${tid} not found in ${planArg}`, 3);
    }

    const outPath = join(workspace, `task-${tid}-brief.md`);
    writeAtomic(outPath, result.content);
    const briefBytes = Buffer.byteLength(result.content, 'utf8');
    briefLines.push(`BRIEF_${tid}=${toPosixPath(outPath)} (${result.lines} lines, ${briefBytes} bytes)`);

    const briefChunks = computeSafeChunkRanges(result.content);

    if (briefChunks.includes(',')) {
      briefLines.push(`BRIEF_${tid}_CHUNKS=${briefChunks}`);
    }

    if (result.closingHeading) {
      closingHeading = result.closingHeading;
    }
  }

  const output = [
    `WORKSPACE=${toPosixPath(workspace)}`,
    `REPO_ROOT=${toPosixPath(repoRoot)}`,
    `BRANCH=${branch}`,
    `HEAD=${head}`,
    `SHORT_HEAD=${shortHead}`,
    `DIRTY_COUNT=${dirtyCount}`,
  ];

  if (dirtyFiles.length > 0) {
    output.push(`DIRTY_FILES=${dirtyFiles.join(',')}`);
  }

  output.push(
    `IS_WORKTREE=${isWorktree}`,
    `CONFIG_FILES=${configFiles.join(',')}`,
    `PLAN_LINES=${planLines}`,
    `PLAN_BYTES=${planBytes}`,
    `PLAN_CHUNKS=${planChunks}`,
  );

  if (linkedSpec) {
    output.push(
      `SPEC_PATH=${linkedSpec.specPath}`,
      `SPEC_LINES=${linkedSpec.specLines}`,
      `SPEC_BYTES=${linkedSpec.specBytes}`,
      `SPEC_CHUNKS=${linkedSpec.specChunks}`,
      `SPEC_SECTIONS=${linkedSpec.specSections}`,
    );
  }

  output.push(
    `FILE_LINES=${fileLines.join(',')}`,
    `PROGRESS_EXISTS=${progressExists}`,
    `CONVENTIONS_EXISTS=${conventionsExists}`,
    `TASKS=${parsed.topLevelTaskIds.join(',')}`,
    `TASK_COUNT=${parsed.topLevelTaskIds.length}`,
    ...briefLines,
  );

  if (closingHeading) {
    output.push(`CLOSING_HEADING=${closingHeading}`);
  }

  process.stdout.write(`${output.join('\n')}\n`);
}

function cmdTaskBrief(planArg, taskId, outArg, cwd) {
  const { workspace, planAbs, planExists } = resolveWorkspace(planArg, cwd);

  if (!planExists) {
    const cached = join(workspace, `task-${taskId}-brief.md`);

    if (existsSync(cached) && statSync(cached).size > 0) {
      process.stderr.write(`task-brief: warning: ${planArg} not found; serving cached brief\n`);
      const target = outArg ? resolve(cwd, outArg) : cached;

      if (resolve(target) !== resolve(cached)) {
        copyFileSync(cached, target);
      }

      const lineCount = readFileSync(cached, 'utf8').split('\n').length - 1;
      process.stdout.write(`wrote ${toPosixPath(target)}: ${lineCount} lines\n`);
      return;
    }

    fail(`no such plan file: ${planArg}`, 2);
  }

  const outPath = outArg ? resolve(cwd, outArg) : join(workspace, `task-${taskId}-brief.md`);
  const parsed = parsePlan(readFileSync(planAbs, 'utf8'));
  const result = extractTaskBrief(parsed, planArg, taskId);

  for (const w of result.warnings) {
    process.stderr.write(`${w}\n`);
  }

  if (!result.found || result.content.length === 0) {
    fail(`task ${taskId} not found in ${planArg} (no heading matching 'Task ${taskId}')`, 3);
  }

  writeAtomic(outPath, result.content);
  process.stdout.write(`wrote ${toPosixPath(outPath)}: ${result.lines} lines\n`);
}

const ADAPTIVE_SMALL_DIFF_LINE_LIMIT = 400;
const ADAPTIVE_SMALL_DIFF_CONTEXT = 5;
const ADAPTIVE_LARGE_DIFF_CONTEXT = 3;

function countChangedDiffLines(repoRoot, baseFull, headFull) {
  const numstatOut = runGit(['diff', '--numstat', `${baseFull}..${headFull}`], repoRoot).stdout;
  let total = 0;

  for (const rawLine of numstatOut.split(/\r?\n/)) {
    if (!rawLine) {
      continue;
    }

    const parts = rawLine.split('\t');

    if (parts.length < 2) {
      continue;
    }

    const added = Number(parts[0]);
    const deleted = Number(parts[1]);

    if (Number.isFinite(added)) {
      total += added;
    }

    if (Number.isFinite(deleted)) {
      total += deleted;
    }
  }

  return total;
}

function resolveDiffContextLines(repoRoot, baseFull, headFull, explicitContext) {
  if (explicitContext !== null && explicitContext !== undefined) {
    return explicitContext;
  }

  const changedLines = countChangedDiffLines(repoRoot, baseFull, headFull);
  return changedLines <= ADAPTIVE_SMALL_DIFF_LINE_LIMIT
    ? ADAPTIVE_SMALL_DIFF_CONTEXT
    : ADAPTIVE_LARGE_DIFF_CONTEXT;
}

const GENERATED_DATA_BASENAMES = new Set([
  'PUBLISH_GUIDE.md',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
]);

const GENERATED_DATA_EXTS = new Set(['.srt', '.snap']);

function isGeneratedOrDataArtifact(relPath) {
  const base = basename(relPath);
  const ext = extname(relPath).toLowerCase();
  return GENERATED_DATA_BASENAMES.has(base) || GENERATED_DATA_EXTS.has(ext);
}

function parseDiffGitPath(headerLine) {
  const marker = ' b/';
  const idx = headerLine.lastIndexOf(marker);

  if (idx !== -1) {
    let p = headerLine.slice(idx + marker.length).trim();

    if (p.startsWith('"') && p.endsWith('"') && p.length >= 2) {
      p = p.slice(1, -1);
    }

    return p;
  }

  return headerLine.slice('diff --git '.length).trim();
}

const GENERATED_SUMMARY_MIN_LINES = 24;
const GENERATED_SUMMARY_HEAD_LINES = 8;
const GENERATED_SUMMARY_TAIL_LINES = 4;

function splitDiffFileSections(annotatedDiff) {
  const trimmed = annotatedDiff.trimEnd();

  if (trimmed.length === 0) {
    return [];
  }

  const lines = trimmed.split('\n');
  const sections = [];
  let current = null;

  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      if (current) {
        sections.push(current);
      }

      current = {
        file: parseDiffGitPath(line),
        lines: [line],
        added: 0,
        removed: 0,
        deleted: false,
      };
      continue;
    }

    if (!current) {
      continue;
    }

    current.lines.push(line);

    if (line.startsWith('+++ b/')) {
      current.file = line.slice('+++ b/'.length).trim();
    } else if (line === '+++ /dev/null') {
      current.deleted = true;
    } else if (line.startsWith('-|-')) {
      current.removed += 1;
    } else {
      const pipeIdx = line.indexOf('|+');

      if (pipeIdx > 0 && isAsciiDigit(line.charCodeAt(0))) {
        current.added += 1;
      }
    }
  }

  if (current) {
    sections.push(current);
  }

  return sections;
}

function summarizeDiffSections(
  annotatedDiff,
  { summarizeGenerated = false, summarizeDeleted = false } = {},
) {
  const sections = splitDiffFileSections(annotatedDiff);

  if (sections.length === 0) {
    return { diffText: '', summarizedStats: new Map(), summarizedGeneratedCount: 0, summarizedDeletedCount: 0 };
  }

  const outLines = [];
  const summarizedStats = new Map();
  let summarizedGeneratedCount = 0;
  let summarizedDeletedCount = 0;

  for (const section of sections) {
    const collapseGenerated =
      summarizeGenerated &&
      isGeneratedOrDataArtifact(section.file) &&
      section.lines.length > GENERATED_SUMMARY_MIN_LINES;
    const collapseDeleted =
      !collapseGenerated &&
      summarizeDeleted &&
      section.deleted &&
      section.added === 0 &&
      section.lines.length > GENERATED_SUMMARY_MIN_LINES;

    if (collapseGenerated || collapseDeleted) {
      const firstHunkIdx = section.lines.findIndex((l) => l.startsWith('@@ '));
      const headerEnd = firstHunkIdx >= 0 ? firstHunkIdx + 1 : Math.min(4, section.lines.length);
      const headerLines = section.lines.slice(0, headerEnd);
      const bodyLines = section.lines.slice(headerEnd);

      if (bodyLines.length > GENERATED_SUMMARY_HEAD_LINES + GENERATED_SUMMARY_TAIL_LINES + 2) {
        const omittedCount =
          bodyLines.length - GENERATED_SUMMARY_HEAD_LINES - GENERATED_SUMMARY_TAIL_LINES;
        const marker = collapseGenerated
          ? `... [${omittedCount} generated/data diff lines omitted; inspect ${section.file} on disk if needed] ...`
          : `... [${omittedCount} deleted-file diff lines omitted; inspect prior commit via git show if needed] ...`;

        outLines.push(
          ...headerLines,
          ...bodyLines.slice(0, GENERATED_SUMMARY_HEAD_LINES),
          marker,
          ...bodyLines.slice(-GENERATED_SUMMARY_TAIL_LINES),
        );
        summarizedStats.set(section.file, {
          added: section.added,
          removed: section.removed,
          reason: collapseGenerated ? 'generated' : 'deleted',
        });

        if (collapseGenerated) {
          summarizedGeneratedCount += 1;
        } else {
          summarizedDeletedCount += 1;
        }

        continue;
      }
    }

    outLines.push(...section.lines);
  }

  return {
    diffText: outLines.join('\n'),
    summarizedStats,
    summarizedGeneratedCount,
    summarizedDeletedCount,
  };
}

function buildDiffIndexEntries(annotatedDiff, summarizedStats = new Map()) {
  const trimmed = annotatedDiff.trimEnd();

  if (trimmed.length === 0) {
    return [];
  }

  const lines = trimmed.split('\n');
  const entries = [];
  let current = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (line.startsWith('diff --git ')) {
      if (current) {
        current.endOffset = i - 1;
        entries.push(current);
      }

      current = {
        file: parseDiffGitPath(line),
        startOffset: i,
        endOffset: i,
        added: 0,
        removed: 0,
        summarized: false,
        summarizedReason: null,
      };
      continue;
    }

    if (!current) {
      continue;
    }

    if (line.startsWith('+++ b/')) {
      current.file = line.slice('+++ b/'.length).trim();
    } else if (line.startsWith('-|-')) {
      current.removed += 1;
    } else {
      const pipeIdx = line.indexOf('|+');

      if (pipeIdx > 0 && isAsciiDigit(line.charCodeAt(0))) {
        current.added += 1;
      }
    }
  }

  if (current) {
    current.endOffset = lines.length - 1;
    entries.push(current);
  }

  for (const entry of entries) {
    const original = summarizedStats.get(entry.file);

    if (original) {
      entry.added = original.added;
      entry.removed = original.removed;
      entry.summarized = true;
      entry.summarizedReason = original.reason;
    }
  }

  return entries;
}

function cmdReviewPackage(
  planArg,
  baseRef,
  headRef,
  outArg,
  cwd,
  { allowEmpty = false, contextLines = null, summarizeGenerated = false, summarizeDeleted = false } = {},
) {
  const resolvedHeadRef = headRef || 'HEAD';
  const { workspace, repoRoot } = resolveWorkspace(planArg, cwd);

  const verifyBase = runGit(['rev-parse', '--verify', '--quiet', `${baseRef}^{commit}`], repoRoot, true);

  if (verifyBase.status !== 0) {
    fail(`bad BASE: ${baseRef}`, 2);
  }

  const verifyHead = runGit(['rev-parse', '--verify', '--quiet', `${resolvedHeadRef}^{commit}`], repoRoot, true);

  if (verifyHead.status !== 0) {
    fail(`bad HEAD: ${resolvedHeadRef}`, 2);
  }

  const baseFull = verifyBase.stdout.trim();
  const headFull = verifyHead.stdout.trim();

  const ancestorCheck = runGit(['merge-base', '--is-ancestor', baseFull, headFull], repoRoot, true);

  if (ancestorCheck.status !== 0) {
    fail(`HEAD is not a descendant of BASE: ${baseRef}..${resolvedHeadRef}`, 3);
  }

  const commitCount = Number(runGit(['rev-list', '--count', `${baseFull}..${headFull}`], repoRoot).stdout.trim());
  const baseShort = runGit(['rev-parse', '--short', baseFull], repoRoot).stdout.trim();
  const headShort = runGit(['rev-parse', '--short', headFull], repoRoot).stdout.trim();
  const statusOut = runGit(['status', '--porcelain'], repoRoot).stdout;
  const dirtyCount = statusOut.split(/\r?\n/).filter((l) => l.length > 0).length;

  if (!Number.isFinite(commitCount) || commitCount <= 0) {
    if (!allowEmpty) {
      fail(`empty commit range: ${baseRef}..${resolvedHeadRef}`, 3);
    }

    process.stdout.write(
      [
        'DIFF_PATH=NONE',
        `BASE=${baseFull}`,
        `HEAD=${headFull}`,
        `SHORT_BASE=${baseShort}`,
        `SHORT_HEAD=${headShort}`,
        'COMMITS=0',
        'LINES=0',
        'BYTES=0',
        'DIFF_CHUNKS=',
        `DIRTY_COUNT=${dirtyCount}`,
        'COMMIT_LIST=',
        'TOUCHED_FILE_LINES=',
        `CONTEXT_LINES=${contextLines ?? ADAPTIVE_SMALL_DIFF_CONTEXT}`,
      ].join('\n') + '\n',
    );
    return;
  }

  const outPath = outArg
    ? resolve(cwd, outArg)
    : join(workspace, `review-${baseShort}..${headShort}.diff`);

  const resolvedContext = resolveDiffContextLines(repoRoot, baseFull, headFull, contextLines);
  const logOut = runGit(['log', '--format=medium', `${baseFull}..${headFull}`], repoRoot).stdout;
  const commitListRaw = runGit(['log', '--format=%h %s', '-n', '10', `${baseFull}..${headFull}`], repoRoot).stdout;
  const commitList = commitListRaw
    .split(/\r?\n/)
    .map((l) => l.trim().replaceAll('|', '/'))
    .filter((l) => l.length > 0)
    .join(' | ');
  const statOut = runGit(['diff', '--stat', `${baseFull}..${headFull}`], repoRoot).stdout;
  const diffOut = runGit(['diff', `-U${resolvedContext}`, `${baseFull}..${headFull}`], repoRoot).stdout;
  const annotatedDiff = annotateDiffWithLineNumbers(diffOut);
  const {
    diffText: finalDiffText,
    summarizedStats,
    summarizedGeneratedCount,
    summarizedDeletedCount,
  } = summarizeGenerated || summarizeDeleted
    ? summarizeDiffSections(annotatedDiff, { summarizeGenerated, summarizeDeleted })
    : {
        diffText: annotatedDiff.trimEnd(),
        summarizedStats: new Map(),
        summarizedGeneratedCount: 0,
        summarizedDeletedCount: 0,
      };
  const trimmedDiff = finalDiffText.trimEnd();
  const diffEntries = buildDiffIndexEntries(trimmedDiff, summarizedStats);

  const prefixBeforeIndex = [
    `# Review package: ${baseFull}..${headFull}`,
    '',
    '## Commits',
    logOut.trimEnd(),
    '',
    '## Files changed',
    statOut.trimEnd(),
    '',
  ];

  const diffHeading =
    '## Diff (annotated with target-file line numbers: `<line>|+` added, `<line>| ` context, `-|-` removed)';

  let pkgSections;

  if (diffEntries.length > 0) {
    const indexHeading = '## Diff Index (file -> diff line range)';
    const placeholderSection = [
      ...prefixBeforeIndex,
      indexHeading,
      ...diffEntries.map(() => '-'),
      '',
      diffHeading,
    ];
    const diffBaseLine = placeholderSection.join('\n').split('\n').length + 1;
    const indexLines = diffEntries.map((entry) => {
      const startLine = diffBaseLine + entry.startOffset;
      const endLine = diffBaseLine + entry.endOffset;
      const tag =
        entry.summarizedReason === 'generated'
          ? ' [generated/data, summarized]'
          : entry.summarizedReason === 'deleted'
            ? ' [deleted, summarized]'
            : isGeneratedOrDataArtifact(entry.file)
              ? ' [generated/data]'
              : '';
      return `- \`${entry.file}\` (+${entry.added}/-${entry.removed})${tag}: L${startLine}-L${endLine}`;
    });

    pkgSections = [
      ...prefixBeforeIndex,
      indexHeading,
      ...indexLines,
      '',
      diffHeading,
      trimmedDiff,
      '',
    ];
  } else {
    pkgSections = [...prefixBeforeIndex, diffHeading, trimmedDiff, ''];
  }

  const pkgContent = pkgSections.join('\n');

  writeAtomic(outPath, pkgContent);
  const bytes = Buffer.byteLength(pkgContent, 'utf8');
  const lines = countExactLines(pkgContent);
  const diffChunks = computeSafeChunkRanges(pkgContent);
  const touchedFileLines = extractTouchedFileLines(repoRoot, baseFull, headFull);

  const outputLines = [
    `DIFF_PATH=${toPosixPath(outPath)}`,
    `BASE=${baseFull}`,
    `HEAD=${headFull}`,
    `SHORT_BASE=${baseShort}`,
    `SHORT_HEAD=${headShort}`,
    `COMMITS=${commitCount}`,
    `LINES=${lines}`,
    `BYTES=${bytes}`,
    `DIFF_CHUNKS=${diffChunks}`,
    `DIRTY_COUNT=${dirtyCount}`,
    `COMMIT_LIST=${commitList}`,
    `TOUCHED_FILE_LINES=${touchedFileLines.join(',')}`,
    `CONTEXT_LINES=${resolvedContext}`,
  ];

  if (summarizeGenerated) {
    outputLines.push(`SUMMARIZED_GENERATED_FILES=${summarizedGeneratedCount}`);
  }

  if (summarizeDeleted) {
    outputLines.push(`SUMMARIZED_DELETED_FILES=${summarizedDeletedCount}`);
  }

  process.stdout.write(`${outputLines.join('\n')}\n`);
}

function cmdCommitPackage(
  planArg,
  baseRef,
  message,
  files,
  cwd,
  { allowEmpty = false, contextLines = null, summarizeGenerated = false, summarizeDeleted = false } = {},
) {
  if (!message || message.trim().length === 0) {
    fail('sdd-ops commit-package: non-empty -m/--message is required', 2);
  }

  if (!Array.isArray(files) || files.length === 0) {
    fail('sdd-ops commit-package: at least one scoped file path is required after --', 2);
  }

  for (const rawFile of files) {
    const trimmed = rawFile.trim();

    if (
      trimmed.length === 0 ||
      trimmed === '.' ||
      trimmed === './' ||
      trimmed === '..' ||
      trimmed === '-A' ||
      trimmed === '--all'
    ) {
      fail(`sdd-ops commit-package: refusing overly broad or invalid pathspec "${rawFile}"`, 2);
    }
  }

  const { repoRoot } = resolveWorkspace(planArg, cwd);
  runGit(['add', '--', ...files], repoRoot);
  runGit(['commit', '-m', message], repoRoot);
  cmdReviewPackage(planArg, baseRef, 'HEAD', undefined, cwd, {
    allowEmpty,
    contextLines,
    summarizeGenerated,
    summarizeDeleted,
  });
}

function cmdCleanup(planArg, cwd) {
  const { workspace, repoRoot } = resolveWorkspace(planArg, cwd, { create: false });
  const isWorktree = detectIsWorktree(repoRoot);

  if (!workspace || !existsSync(workspace)) {
    process.stdout.write(`REMOVED=false\nIS_WORKTREE=${isWorktree}\n`);
    return;
  }

  rmSync(workspace, { recursive: true, force: true });
  process.stdout.write(`REMOVED=true\nWORKSPACE=${toPosixPath(workspace)}\nIS_WORKTREE=${isWorktree}\n`);
}

// --- CLI Entrypoint ---

function main() {
  const argv = process.argv.slice(2);

  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(
      [
        'Usage:',
        '  node sdd-ops.mjs setup [-C DIR] PLAN_FILE',
        '  node sdd-ops.mjs workspace [-C DIR] PLAN_FILE',
        '  node sdd-ops.mjs task-brief [-C DIR] PLAN_FILE TASK_ID [OUTFILE]',
        '  node sdd-ops.mjs review-package [--allow-empty] [--summarize-generated] [--summarize-deleted] [--context N] [-C DIR] PLAN_FILE BASE [HEAD] [OUTFILE]',
        '  node sdd-ops.mjs commit-package [--allow-empty] [--summarize-generated] [--summarize-deleted] [--context N] [-C DIR] PLAN_FILE BASE -m MESSAGE -- FILES...',
        '  node sdd-ops.mjs cleanup [-C DIR] PLAN_FILE',
      ].join('\n') + '\n',
    );
    process.exit(0);
  }

  const subcommand = argv[0];
  let rest = argv.slice(1);
  let cwd = process.cwd();
  let allowEmpty = false;
  let summarizeGenerated = false;
  let summarizeDeleted = false;
  let contextLines = null;

  while (rest.length > 0) {
    if (rest[0] === '-C') {
      if (!rest[1] || !existsSync(rest[1]) || !statSync(rest[1]).isDirectory()) {
        fail(`bad -C directory: ${rest[1] ?? ''}`, 2);
      }

      cwd = resolve(rest[1]);
      rest = rest.slice(2);
    } else if (
      (subcommand === 'review-package' || subcommand === 'commit-package') &&
      rest[0] === '--allow-empty'
    ) {
      allowEmpty = true;
      rest = rest.slice(1);
    } else if (
      (subcommand === 'review-package' || subcommand === 'commit-package') &&
      rest[0] === '--summarize-generated'
    ) {
      summarizeGenerated = true;
      rest = rest.slice(1);
    } else if (
      (subcommand === 'review-package' || subcommand === 'commit-package') &&
      rest[0] === '--summarize-deleted'
    ) {
      summarizeDeleted = true;
      rest = rest.slice(1);
    } else if (
      (subcommand === 'review-package' || subcommand === 'commit-package') &&
      (rest[0] === '--context' || rest[0] === '-U')
    ) {
      const parsedContext = Number(rest[1]);

      if (!rest[1] || !Number.isInteger(parsedContext) || parsedContext < 0 || parsedContext > 20) {
        fail(`bad --context value (expected integer 0..20): ${rest[1] ?? ''}`, 2);
      }

      contextLines = parsedContext;
      rest = rest.slice(2);
    } else {
      break;
    }
  }

  switch (subcommand) {
    case 'workspace':
      if (rest.length !== 1) fail('usage: sdd-ops.mjs workspace [-C DIR] PLAN_FILE', 2);
      cmdWorkspace(rest[0], cwd);
      break;
    case 'setup':
      if (rest.length !== 1) fail('usage: sdd-ops.mjs setup [-C DIR] PLAN_FILE', 2);
      cmdSetup(rest[0], cwd);
      break;
    case 'task-brief':
      if (rest.length < 2 || rest.length > 3) {
        fail('usage: sdd-ops.mjs task-brief [-C DIR] PLAN_FILE TASK_ID [OUTFILE]', 2);
      }
      cmdTaskBrief(rest[0], rest[1], rest[2], cwd);
      break;
    case 'review-package':
      if (rest.length < 2 || rest.length > 4) {
        fail(
          'usage: sdd-ops.mjs review-package [--allow-empty] [--summarize-generated] [--summarize-deleted] [--context N] [-C DIR] PLAN_FILE BASE [HEAD] [OUTFILE]',
          2,
        );
      }
      cmdReviewPackage(rest[0], rest[1], rest[2], rest[3], cwd, {
        allowEmpty,
        contextLines,
        summarizeGenerated,
        summarizeDeleted,
      });
      break;
    case 'commit-package': {
      const sepIdx = rest.indexOf('--');

      if (sepIdx === -1) {
        fail(
          'usage: sdd-ops.mjs commit-package [--allow-empty] [--summarize-generated] [--summarize-deleted] [--context N] [-C DIR] PLAN_FILE BASE -m MESSAGE -- FILES...',
          2,
        );
      }

      const preArgs = rest.slice(0, sepIdx);
      const fileArgs = rest.slice(sepIdx + 1);
      const positional = [];
      let commitMessage = '';

      for (let i = 0; i < preArgs.length; i += 1) {
        const arg = preArgs[i];

        if (arg === '-m' || arg === '--message') {
          if (i + 1 >= preArgs.length) {
            fail('sdd-ops commit-package: missing value for -m/--message', 2);
          }

          commitMessage = preArgs[i + 1];
          i += 1;
        } else if (arg === '--allow-empty') {
          allowEmpty = true;
        } else if (arg === '--summarize-generated') {
          summarizeGenerated = true;
        } else if (arg === '--summarize-deleted') {
          summarizeDeleted = true;
        } else if (arg === '--context' || arg === '-U') {
          const parsedContext = Number(preArgs[i + 1]);

          if (i + 1 >= preArgs.length || !Number.isInteger(parsedContext) || parsedContext < 0 || parsedContext > 20) {
            fail(`bad --context value (expected integer 0..20): ${preArgs[i + 1] ?? ''}`, 2);
          }

          contextLines = parsedContext;
          i += 1;
        } else {
          positional.push(arg);
        }
      }

      if (positional.length !== 2) {
        fail(
          'usage: sdd-ops.mjs commit-package [--allow-empty] [--summarize-generated] [--summarize-deleted] [--context N] [-C DIR] PLAN_FILE BASE -m MESSAGE -- FILES...',
          2,
        );
      }

      cmdCommitPackage(positional[0], positional[1], commitMessage, fileArgs, cwd, {
        allowEmpty,
        contextLines,
        summarizeGenerated,
        summarizeDeleted,
      });
      break;
    }
    case 'cleanup':
      if (rest.length !== 1) fail('usage: sdd-ops.mjs cleanup [-C DIR] PLAN_FILE', 2);
      cmdCleanup(rest[0], cwd);
      break;
    default:
      fail(`unknown subcommand: ${subcommand}`, 2);
  }
}

main();

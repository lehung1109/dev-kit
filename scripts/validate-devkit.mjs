import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RULE_BYTE_LIMIT = 24000;
const REQUIRED_MODELS = [
  'Gemini 4 Neon (High)',
  'Gemini Helium (High)',
  'Gemini Helium (Low)',
];
const RETIRED_MODEL_TERMS = ['Gemini Hydrogen', 'Hydrogen'];

const errors = [];

function fail(message) {
  errors.push(message);
}

function readUtf8(relPath) {
  return readFileSync(join(ROOT, relPath), 'utf8');
}

function collectMarkdownFiles(dirPath) {
  const results = [];

  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = join(dirPath, entry.name);

    if (entry.isDirectory()) {
      results.push(...collectMarkdownFiles(fullPath));
    } else if (entry.name.endsWith('.md')) {
      results.push(fullPath);
    }
  }

  return results;
}

function extractFrontmatter(content) {
  const normalized = content.replaceAll('\r\n', '\n');

  if (!normalized.startsWith('---\n')) {
    return null;
  }

  const endIndex = normalized.indexOf('\n---\n', 4);

  if (endIndex === -1) {
    return null;
  }

  return normalized.slice(4, endIndex);
}

function extractSkillAssetLinks(content) {
  const links = [];

  for (const prefix of ['(references/', '(scripts/']) {
    let cursor = 0;

    while (cursor < content.length) {
      const open = content.indexOf(prefix, cursor);

      if (open === -1) {
        break;
      }

      const close = content.indexOf(')', open + 1);

      if (close === -1) {
        break;
      }

      links.push(content.slice(open + 1, close));
      cursor = close + 1;
    }
  }

  return links;
}

// 1. Validate plugin.json
const manifestPath = join(ROOT, 'plugin.json');

if (!existsSync(manifestPath)) {
  fail('Missing plugin.json at repository root.');
} else {
  try {
    const manifest = JSON.parse(readUtf8('plugin.json'));

    for (const key of ['name', 'version', 'description']) {
      if (typeof manifest[key] !== 'string' || manifest[key].trim().length === 0) {
        fail(`plugin.json is missing a non-empty "${key}" string.`);
      }
    }
  } catch (err) {
    fail(`plugin.json is not valid JSON: ${err.message}`);
  }
}

// 2. Validate rules/AGENTS.md exists and fits within Antigravity's 24 KB cap
const rulesPath = join(ROOT, 'rules', 'AGENTS.md');

if (!existsSync(rulesPath)) {
  fail('Missing rules/AGENTS.md.');
} else {
  const size = statSync(rulesPath).size;

  if (size > RULE_BYTE_LIMIT) {
    fail(`rules/AGENTS.md is ${size} bytes, exceeding the ${RULE_BYTE_LIMIT}-byte per-file limit.`);
  }
}

// 3. Validate every skill under skills/<name>/SKILL.md
const skillsDir = join(ROOT, 'skills');

if (!existsSync(skillsDir)) {
  fail('Missing skills/ directory.');
} else {
  const skillEntries = readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory());

  if (skillEntries.length === 0) {
    fail('No skill directories found under skills/.');
  }

  for (const entry of skillEntries) {
    const skillDir = join(skillsDir, entry.name);
    const skillMdPath = join(skillDir, 'SKILL.md');

    if (!existsSync(skillMdPath)) {
      fail(`skills/${entry.name}/ is missing SKILL.md.`);
      continue;
    }

    const content = readFileSync(skillMdPath, 'utf8');
    const frontmatter = extractFrontmatter(content);

    if (!frontmatter) {
      fail(`skills/${entry.name}/SKILL.md is missing valid YAML frontmatter.`);
    } else {
      const lines = frontmatter.split('\n');
      const nameLine = lines.find((line) => line.startsWith('name:'));
      const descLine = lines.find((line) => line.startsWith('description:'));

      if (!nameLine || nameLine.slice('name:'.length).trim() !== entry.name) {
        fail(`skills/${entry.name}/SKILL.md frontmatter name does not match directory "${entry.name}".`);
      }

      if (!descLine) {
        fail(`skills/${entry.name}/SKILL.md frontmatter is missing "description".`);
      }
    }

    for (const model of REQUIRED_MODELS) {
      if (!content.includes(model)) {
        fail(`skills/${entry.name}/SKILL.md is missing required model name "${model}".`);
      }
    }

    for (const assetLink of extractSkillAssetLinks(content)) {
      const targetPath = join(skillDir, assetLink);

      if (!existsSync(targetPath)) {
        fail(`skills/${entry.name}/SKILL.md references missing file "${assetLink}".`);
      }
    }
  }
}

// 4. Guard against retired model names outside docs/superpowers/archive/
const activeFiles = [
  join(ROOT, 'plugin.json'),
  join(ROOT, 'README.md'),
  join(ROOT, 'rules', 'AGENTS.md'),
  ...collectMarkdownFiles(join(ROOT, 'skills')),
].filter((filePath) => existsSync(filePath));

for (const filePath of activeFiles) {
  const content = readFileSync(filePath, 'utf8');

  for (const retiredTerm of RETIRED_MODEL_TERMS) {
    if (content.includes(retiredTerm)) {
      const rel = filePath.slice(ROOT.length + 1).replaceAll('\\', '/');
      fail(`${rel} still contains retired model reference "${retiredTerm}".`);
    }
  }
}

if (errors.length > 0) {
  console.error('dev-kit validation failed:');

  for (const err of errors) {
    console.error(`  - ${err}`);
  }

  process.exit(1);
}

const rulesSize = statSync(rulesPath).size;
console.log(`dev-kit validation passed (${activeFiles.length} active files checked; rules/AGENTS.md = ${rulesSize} bytes).`);

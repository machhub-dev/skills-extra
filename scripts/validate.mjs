#!/usr/bin/env node
// Checks every skill against the Agent Skills spec (https://agentskills.io/specification)
// and keeps the Claude Code, Codex/ChatGPT, Cursor and Antigravity manifests in sync.
//
// Usage: node scripts/validate.mjs [--tag vX.Y.Z]

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const fail = (msg) => errors.push(msg);

const readJson = (rel) => {
  try {
    return JSON.parse(readFileSync(join(root, rel), 'utf8'));
  } catch (err) {
    fail(`${rel}: ${err.message}`);
    return {};
  }
};

// --- Skills -----------------------------------------------------------------

const ALLOWED_KEYS = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools']);
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const unquote = (v) => {
  const s = v.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
  return s;
};

// Frontmatter here is flat `key: value` plus one nested string map (metadata).
function parseFrontmatter(text, rel) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
  if (!match) {
    fail(`${rel}: missing YAML frontmatter`);
    return null;
  }
  const data = {};
  let nested = null;
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const child = line.match(/^\s+([A-Za-z0-9_.-]+):\s*(.*)$/);
    if (child && nested) {
      data[nested][child[1]] = unquote(child[2]);
      continue;
    }
    const top = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!top) {
      fail(`${rel}: cannot parse frontmatter line "${line}"`);
      continue;
    }
    const [, key, value] = top;
    if (value.trim() === '') {
      data[key] = {};
      nested = key;
    } else {
      data[key] = unquote(value);
      nested = null;
    }
  }
  return data;
}

const skillsDir = join(root, 'skills');
const skills = readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

for (const dir of skills) {
  const rel = `skills/${dir}/SKILL.md`;
  if (!existsSync(join(root, rel))) {
    fail(`${rel}: missing`);
    continue;
  }
  const fm = parseFrontmatter(readFileSync(join(root, rel), 'utf8'), rel);
  if (!fm) continue;

  for (const key of Object.keys(fm)) {
    if (!ALLOWED_KEYS.has(key)) fail(`${rel}: unsupported frontmatter key "${key}" (move it under metadata)`);
  }
  if (typeof fm.name !== 'string' || !NAME_RE.test(fm.name) || fm.name.length > 64) {
    fail(`${rel}: name must be 1-64 chars of a-z, 0-9 and single hyphens`);
  } else if (fm.name !== dir) {
    fail(`${rel}: name "${fm.name}" must match folder "${dir}"`);
  }
  if (typeof fm.description !== 'string' || fm.description.length < 1 || fm.description.length > 1024) {
    fail(`${rel}: description must be 1-1024 chars`);
  } else if (/[<>]/.test(fm.description)) {
    fail(`${rel}: description must not contain < or >`);
  }
  if (fm.compatibility !== undefined && (typeof fm.compatibility !== 'string' || fm.compatibility.length > 500)) {
    fail(`${rel}: compatibility must be a string of at most 500 chars`);
  }
  if (fm.metadata !== undefined && typeof fm.metadata !== 'object') {
    fail(`${rel}: metadata must be a map of string values`);
  }
}

// Relative links in skill markdown must resolve: a broken link is a pointer an
// agent follows to nothing.
function markdownFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? markdownFiles(join(dir, d.name)) : d.name.endsWith('.md') ? [join(dir, d.name)] : [],
  );
}
for (const file of markdownFiles(skillsDir)) {
  const text = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const path = join(dirname(file), decodeURI(target.split('#')[0]));
    if (!existsSync(path)) fail(`${file.slice(root.length + 1)}: link "${target}" points to nothing`);
  }
}

// --- Manifests --------------------------------------------------------------

const claudePlugin = readJson('.claude-plugin/plugin.json');
const claudeMarket = readJson('.claude-plugin/marketplace.json');
const codexPlugin = readJson('.codex-plugin/plugin.json');
const codexMarket = readJson('.agents/plugins/marketplace.json');
const cursorPlugin = readJson('.cursor-plugin/plugin.json');
const cursorMarket = readJson('.cursor-plugin/marketplace.json');
const antigravityPlugin = readJson('plugin.json');

const pluginManifests = [
  ['.codex-plugin/plugin.json', codexPlugin],
  ['.cursor-plugin/plugin.json', cursorPlugin],
  ['plugin.json', antigravityPlugin],
];
for (const [rel, manifest] of pluginManifests) {
  if (manifest.name !== claudePlugin.name) {
    fail(`${rel}: name "${manifest.name}" differs from .claude-plugin/plugin.json "${claudePlugin.name}"`);
  }
  if (manifest.version !== claudePlugin.version) {
    fail(`${rel}: version ${manifest.version} differs from .claude-plugin/plugin.json ${claudePlugin.version}`);
  }
}
// Antigravity CLI reads the root plugin.json; Codex only skips it because the $schema is foreign.
if (antigravityPlugin.$schema !== 'https://antigravity.google/schemas/v1/plugin.json') {
  fail('plugin.json: $schema must stay https://antigravity.google/schemas/v1/plugin.json so Codex keeps using .codex-plugin/plugin.json');
}
// The Antigravity Marketplace refuses a listing without these: https://antigravity.google/docs/build-plugins/
for (const key of ['displayName', 'description', 'version', 'logo', 'suggestedPrompts', 'author']) {
  if (!antigravityPlugin[key]?.length && !antigravityPlugin[key]?.name) fail(`plugin.json: "${key}" is required by the Antigravity Marketplace`);
}
if ((antigravityPlugin.suggestedPrompts ?? []).length > 3) fail('plugin.json: at most 3 suggestedPrompts');
for (const [rel, market] of [
  ['.claude-plugin/marketplace.json', claudeMarket],
  ['.agents/plugins/marketplace.json', codexMarket],
  ['.cursor-plugin/marketplace.json', cursorMarket],
]) {
  if (!market.plugins?.some((p) => p.name === claudePlugin.name)) {
    fail(`${rel}: no entry for plugin "${claudePlugin.name}"`);
  }
}
for (const entry of codexMarket.plugins ?? []) {
  if (!entry.policy?.installation || !entry.policy?.authentication || !entry.category) {
    fail(`.agents/plugins/marketplace.json: "${entry.name}" needs policy.installation, policy.authentication and category`);
  }
}
if ((codexPlugin.interface?.defaultPrompt ?? []).some((p) => p.length > 128)) {
  fail('.codex-plugin/plugin.json: interface.defaultPrompt entries must be at most 128 chars');
}

// Limits of OpenAI's plugin directory: https://developers.openai.com/plugins/deploy/submission-errors
for (const [key, max] of [['displayName', 30], ['shortDescription', 30], ['longDescription', 4000], ['developerName', 80], ['category', 120], ['logo', 1024], ['composerIcon', 1024]]) {
  const value = codexPlugin.interface?.[key];
  if (!value || value.length > max) fail(`.codex-plugin/plugin.json: interface.${key} is required, at most ${max} chars`);
}
if ((codexPlugin.interface?.defaultPrompt ?? []).length > 3) fail('.codex-plugin/plugin.json: at most 3 interface.defaultPrompt entries');
if (codexPlugin.hooks || codexPlugin.apps) fail('.codex-plugin/plugin.json: the directory refuses hooks and apps');

// Branding assets are referenced by relative path — a missing file shows up as a blank card.
const assetRefs = [
  ['Claude plugin directory', '.claude-plugin/icon.png'],
  ['plugin.json', antigravityPlugin.logo],
  ['.cursor-plugin/plugin.json', cursorPlugin.logo],
  ['.codex-plugin/plugin.json', codexPlugin.interface?.logo],
  ['.codex-plugin/plugin.json', codexPlugin.interface?.composerIcon],
  ...(codexPlugin.interface?.screenshots ?? []).map((s) => ['.codex-plugin/plugin.json', s]),
];
for (const [rel, ref] of assetRefs) {
  if (ref && !existsSync(join(root, ref.replace(/^\.\//, '')))) {
    fail(`${rel}: asset "${ref}" does not exist`);
  }
}
for (const shot of codexPlugin.interface?.screenshots ?? []) {
  if (!/^\.\/assets\/.+\.png$/.test(shot)) {
    fail(`.codex-plugin/plugin.json: screenshot "${shot}" must be a PNG under ./assets/`);
  }
}

const tagIndex = process.argv.indexOf('--tag');
if (tagIndex !== -1) {
  const tag = process.argv[tagIndex + 1];
  if (tag !== `v${claudePlugin.version}`) fail(`tag "${tag}" does not match plugin version v${claudePlugin.version}`);
}

if (errors.length) {
  console.error(errors.map((e) => `✗ ${e}`).join('\n'));
  process.exit(1);
}
console.log(`✓ ${skills.length} skills and 7 manifests valid (${claudePlugin.name}@${claudePlugin.version})`);

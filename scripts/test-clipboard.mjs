#!/usr/bin/env node
// Checks "Copy all files" for real: asks the page's server to put the zip on this
// computer's clipboard, reads the clipboard back, and unpacks the file it names.
// It overwrites the clipboard, so it runs in CI, or anywhere with --yes.
//
// Usage: node scripts/test-clipboard.mjs [--yes]
// Linux needs a display and xclip: xvfb-run -a node scripts/test-clipboard.mjs

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

if (!process.env.CI && !process.argv.includes("--yes")) { console.error("This overwrites your clipboard. Run it with --yes if that is fine."); process.exit(1); }
const root = join(dirname(fileURLToPath(import.meta.url)), ".."), skill = join(root, "skills/interactive-qa");
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: "utf8" }).trim(), qa = (...args) => run(process.execPath, join(skill, "scripts/qa.mjs"), ...args);
const read = {
  win32: () => run("powershell.exe", "-NoProfile", "-STA", "-Command", "[Console]::OutputEncoding = [Text.Encoding]::UTF8; (Get-Clipboard -Format FileDropList).FullName"),
  darwin: () => run("osascript", "-e", "POSIX path of (the clipboard as «class furl»)"),
  linux: () => fileURLToPath(run("xclip", "-selection", "clipboard", "-o", "-t", "text/uri-list")),
}[process.platform];

// A folder name that would break a careless command line.
const dir = mkdtempSync(join(tmpdir(), "qa-")), at = join(dir, "it's a $HOME & café"), session = join(at, "session.json");
try {
  mkdirSync(at); cpSync(join(skill, "templates/session.example.json"), session);
  const url = qa("start", session, "--port", "0");
  try {
    const res = await fetch(url.replace("/?", "/api/copy?"), { method: "POST" }), text = await res.text(); assert.equal(res.status, 200, text);
    const { name } = JSON.parse(text), file = read(); assert.equal(basename(file), name);
    const same = (p) => realpathSync.native(p).normalize("NFC"); assert.equal(same(file), same(join(at, name)));
    const out = join(dir, "out"); mkdirSync(out); if (process.platform === "linux") run("unzip", "-q", file, "-d", out); else run("tar", "-xf", file, "-C", out);
    assert.match(readFileSync(join(out, name.replace(/-spec\.zip$/, ""), "README.md"), "utf8"), /^# /);
    console.log(`✓ ${process.platform}: ${name} is on the clipboard as a file, and unpacks`);
  } finally { qa("stop", session); }
} finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }

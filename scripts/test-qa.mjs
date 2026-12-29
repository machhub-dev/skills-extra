#!/usr/bin/env node
// Drives the interactive-qa page in a real browser, through each way it can
// return answers: the local server, a Claude artifact's database (a stand-in),
// and copy and paste. Also checks the sample sessions of the skills built on it.
//
// Usage: node scripts/test-qa.mjs [--shots DIR]
// Needs npm ci in tests/app first (for Playwright). Set PW_CHROMIUM_PATH to use
// a preinstalled Chromium, and PW_MODULE for the Playwright that matches it.

import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { get, request } from "node:http";
import { networkInterfaces } from "node:os";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "skills/interactive-qa/scripts/qa.mjs");
const samples = { form: "interactive-qa/templates/session.example.json", ideas: "brainstorm-board/templates/brainstorm.json", app: "app-brainstorm/templates/app-brainstorm.json", think: "think-first/templates/think-first.json" };
const { chromium } = createRequire(join(root, "tests/app/package.json"))(process.env.PW_MODULE ?? "@playwright/test");
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });

const qa = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
// Without blocking this process: Playwright answers the page's requests from it.
const wait = async (s, seconds) => (await promisify(execFile)(process.execPath, [cli, "wait", s, "--timeout", String(seconds)])).stdout;
const add = (s, patch, ...more) => execFileSync(process.execPath, [cli, "add", s, "-", ...more], { input: JSON.stringify(patch), encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
const refuses = (s, patch) => { try { add(s, patch); } catch (e) { return e.stderr; } assert.fail("expected an error"); };
const fails = (...args) => { try { qa(...args); } catch (e) { return e.stderr; } assert.fail("expected an error"); };
let dir, browser;
before(async () => { dir = mkdtempSync(join(tmpdir(), "qa-")); browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}); });
after(async () => { await browser.close(); rmSync(dir, { recursive: true, force: true }); });

function session(name, sample, change) {
  const at = join(dir, name); mkdirSync(at);
  cpSync(dirname(join(root, "skills", samples[sample])), at, { recursive: true });
  const file = join(at, "session.json"); cpSync(join(root, "skills", samples[sample]), file); if (change) { const s = JSON.parse(readFileSync(file, "utf8")); change(s); writeFileSync(file, JSON.stringify(s)); } return file;
}
const unrated = (s) => { s.questions.find((q) => q.id === "ideas").review = false; };
async function open(url, { width = 1280, height = 900, init, ...more } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...more }), page = await ctx.newPage(), errors = []; page.setDefaultTimeout(8000);
  // The page must read well without its web fonts, and tests must not need the network.
  if (!shots) await ctx.route(/^https:/, (r) => r.fulfill({ contentType: "text/css", body: "" }));
  page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (init) await page.addInitScript(...[init].flat());
  await page.goto(url); page.done = async () => { assert.deepEqual(errors, []); await ctx.close(); }; return page;
}
// One question shows at a time: walk to it with Back and Next, as a person would.
async function to(page, id) {
  const older = page.locator("#older"); if ((await older.isVisible()) && /^Show/.test(await older.innerText())) await older.click();
  const q = page.locator(`#q-${id}`), next = page.locator("#next"), back = page.locator("#back"); await page.locator("#form .q:not([hidden])").waitFor({ state: "attached" });
  if ((await next.innerText()) === "Back to questions") await next.click();
  while (!(await q.isVisible()) && (await back.isEnabled())) await back.click();
  for (let i = 0; i < 30 && !(await q.isVisible()); i++) await next.click();
  assert.ok(await q.isVisible(), `question ${id}`); return q;
}
const spec = async (page, path) => { await page.locator("#tabs").getByRole("button", { name: "Spec" }).click(); if (path) await page.locator(`[data-path="${path}"]`).click(); return page.locator("#file"); };
const crc32 = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; };
const file = (p) => pathToFileURL(p).href;
const snap = async (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });
const eventually = async (f) => { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 100)); } };

test("every question type, branching, change of mind and notes, over the local server", async () => {
  const s = session("server", "form"), url = qa("start", s, "--port", "0").trim(), page = await open(url);
  try {
    const q = (id) => to(page, id), onMap = (id) => page.locator(`#map [data-q="${id}"]`);
    assert.equal(await page.locator("#form .q:visible").count(), 1); assert.equal(await onMap("trainer").count(), 0); assert.ok(await page.locator("#back").isDisabled());
    await (await q("format")).getByLabel("Training").check();
    await page.locator("#next").click(); await page.locator("#q-trainer").getByRole("textbox").first().fill("A facilitator");
    let x = await q("needs"); await x.getByLabel("Breakout rooms").check(); await x.getByLabel("Something else").check(); await x.getByLabel(/Your own answer/).fill("Good coffee");
    x = await q("people"); await x.getByRole("spinbutton").fill("1"); await x.getByText("Must be 2 or more.").waitFor(); await x.getByRole("spinbutton").fill("24");
    await (await q("budget")).getByRole("spinbutton").fill("30000");
    await (await q("day")).locator("input").fill("2027-03-04");
    await (await q("start")).locator("input").fill("09:30");
    await (await q("deadline")).locator("input").fill("2027-01-20T17:00");
    await (await q("avoid")).locator(".field textarea").fill("Too many slides\nNo breaks");
    await page.locator("#map").getByText("Training", { exact: true }).waitFor();

    // Change of mind, reached from the map: the old answer is kept, the branch closes, dependants are flagged.
    await onMap("format").click(); x = page.locator("#q-format");
    await x.getByLabel("Planning the year").check();
    await x.getByText("Changed from “Training”.").waitFor();
    await x.getByLabel(/Why you changed/).fill("The board asked for it"); await snap(page, "form");
    assert.equal(await onMap("trainer").count(), 0); assert.equal(await page.locator("#map li.was").innerText(), "Training");
    await x.getByRole("button", { name: "Total budget" }).click(); x = page.locator("#q-budget"); await x.getByText("Is this still right?").waitFor();
    await x.getByRole("button", { name: "Still right" }).click();
    await (await q("day")).getByRole("button", { name: "Not sure yet" }).click();
    x = await q("people"); await x.getByRole("button", { name: "Another idea" }).click();
    await x.getByPlaceholder(/alternative/).fill("Two smaller groups"); await x.getByRole("button", { name: "Save idea" }).click(); await x.locator(".talk").getByText("Two smaller groups").waitFor();
    await page.getByRole("button", { name: "Side note" }).click(); await page.locator("#nt").fill("Check school holidays"); await page.getByRole("button", { name: "Save note" }).click();

    await page.getByRole("button", { name: "Send answers" }).click();
    const got = await wait(s, 8);
    for (const t of ["The user sent", "(`format`): Planning the year", "Training → Planning the year. Why: The board asked for it", "Breakout rooms, Good coffee", "24 people", "30000 MYR", "09:30", "Wed 20 Jan 2027, 17:00", "Too many slides / No breaks", "leaning to Thu 4 Mar 2027", "Two smaller groups (on: How many people?)", "Check school holidays", "Who should lead the training?: A facilitator"]) assert.ok(got.includes(t), `${t}\n---\n${got}`);
    assert.match(await wait(s, 0), /Nothing new/); qa("unlock", s); await page.getByText("Sent. Waiting").waitFor({ state: "detached" });

    // A question about a question comes back at once, and the reply shows up live.
    x = await q("budget"); await x.getByPlaceholder("What is unclear?").fill("Is tax included?"); await x.getByRole("button", { name: "Ask", exact: true }).click();
    const asked = await wait(s, 8), id = asked.match(/- `(\w+)` on `budget`: Is tax/)[1];
    execFileSync(process.execPath, [cli, "add", s, "-"], { input: JSON.stringify({ replies: [{ to: id, plain: "Yes, put the full amount.", verbose: "Yes: gross, including SST." }], questions: [{ id: "town", group: "details", type: "short", title: "Which town?", clarify: { plain: "Near is cheaper.", verbose: "Drives transport cost." } }], summary: { text: "A planning offsite for 24." } }) });
    await x.getByText("Yes, put the full amount.").waitFor();
    await page.locator("#tone").getByRole("button", { name: "Verbose" }).click(); await x.getByText("Yes: gross, including SST.").waitFor();
    await (await q("town")).getByText("Drives transport cost.").waitFor();

    // The spec: a folder that follows the answers, with the agent's own files in it.
    execFileSync(process.execPath, [cli, "add", s, "-"], { input: JSON.stringify({ files: [{ path: "plan/venue.md", text: "# Venue brief\n\nFor **24** people. See [Shape](../decisions/01-shape.md).\n\n```\n<b>raw</b>\n```\n" }] }) });
    let f = await spec(page); await f.getByText("A planning offsite for 24.").waitFor(); await f.getByRole("button", { name: "Venue brief" }).click(); await f.getByText("<b>raw</b>").waitFor(); if (shots) await page.screenshot({ path: join(shots, "spec-agent.png") });
    await f.getByRole("button", { name: "Shape" }).click(); await f.getByText("Why: The board asked for it").waitFor(); await f.getByRole("button", { name: "Source" }).click(); await f.getByText("## Purpose").waitFor(); await f.getByRole("button", { name: "Preview" }).click(); await snap(page, "spec");
    await page.locator('[data-path="open-points.md"]').click(); await f.getByText("leaning to Thu 4 Mar 2027").waitFor();
    await page.locator('[data-path="decisions/01-shape.md"]').click(); await f.getByRole("button", { name: "Change: Purpose" }).click(); assert.ok(await page.locator("#q-format").isVisible());
    const out = join(dirname(s), "out"); qa("spec", s, "-o", out); assert.match(readFileSync(join(out, "decisions/01-shape.md"), "utf8"), /\*\*Planning the year\*\*/); assert.match(readFileSync(join(out, "plan/venue.md"), "utf8"), /Venue brief/); assert.match(readFileSync(join(out, "README.md"), "utf8"), /\| \[Group size\]\(decisions\/02-details.md\) \| 24 people \|/);
    // Answers survive a reload.
    await page.reload(); assert.equal(await (await q("people")).getByRole("spinbutton").inputValue(), "24");
    await page.done();
  } finally { qa("stop", s); }
  assert.equal(existsSync(s.replace(".json", ".server.json")), false);
});

test("a new question does not disturb the one being typed", async () => {
  const s = session("typing", "form"), page = await open(qa("start", s, "--port", "0").trim());
  try {
    const box = (await to(page, "avoid")).locator(".field textarea"); await box.click(); await page.keyboard.type("Half a sen");
    execFileSync(process.execPath, [cli, "add", s, "-"], { input: JSON.stringify({ questions: [{ id: "extra", group: "shape", type: "short", title: "Extra?", clarify: { plain: "a", verbose: "b" } }] }) });
    await page.locator('#map [data-q="extra"]').waitFor(); await page.keyboard.type("tence");
    assert.equal(await box.inputValue(), "Half a sentence"); await page.done();
  } finally { qa("stop", s); }
});

test("going straight back to the first answer leaves no trace", async () => {
  const s = session("back", "form"), page = await open(file(qa("build", s).trim()));
  const f = await to(page, "format");
  await f.getByLabel("Training").check(); await (await to(page, "people")).locator("input").fill("9"); await to(page, "format");
  await f.getByLabel("Planning the year").check(); await f.getByRole("button", { name: "Put it back" }).click();
  assert.equal(await f.getByLabel("Training").isChecked(), true); assert.equal(await f.getByText("Changed from").count(), 0); await page.done();
});

const words = (n) => ({ plain: `Plain ${n}.`, balanced: `Balanced ${n}.`, verbose: `Verbose ${n}. `.padEnd(170, "x") });
const pick = (id, more = {}) => ({ id, group: "shape", type: "single", topic: id, title: `Pick ${id}?`, clarify: words(id), options: [{ id: "a", label: "Alpha" }, { id: "b", label: "Beta" }], ...more });
const post = (url, body) => { const u = new URL(url); return new Promise((r) => { const q = request({ host: "127.0.0.1", port: u.port, path: `/api/answers${u.search}`, method: "POST" }, (x) => { x.resume(); r(x.statusCode); }); q.end(JSON.stringify(body)); }); };

test("after sending, the page is locked until the assistant hands it back, and what was answered is out of the way", async () => {
  const s = session("turns", "form"), url = qa("start", s, "--port", "0").trim(), page = await open(url);
  try {
    let x = await to(page, "format"); await x.getByLabel("Training").check();
    x = await to(page, "people"); await x.getByRole("spinbutton").fill("24");
    await x.getByRole("button", { name: "Add a note" }).click(); await x.getByPlaceholder("Side note on this question").fill("Two are remote"); await x.getByRole("button", { name: "Save note" }).click();
    await page.locator("#send").click(); await page.getByText("Sent. Waiting for the assistant.").waitFor(); await snap(page, "locked");
    assert.ok(await page.locator("#send").isDisabled()); assert.ok(await page.locator("#note").isDisabled()); assert.equal(await page.locator("#form .q:visible").count(), 0);
    // An answer can be read again from the map, not changed: not on the page, and not past it.
    await page.locator('#map [data-q="format"]').click(); assert.ok(await page.locator("#q-format").isVisible()); assert.equal(await page.locator("#form").evaluate((e) => e.inert), true);
    assert.equal(await post(url, { session: "team-offsite", ops: [{ p: ["answers", "people", "value"], v: 3 }] }).then(async (c) => (c === 400 ? post(url, { session: JSON.parse(readFileSync(s, "utf8")).id, ops: [{ p: ["answers", "people", "value"], v: 3 }] }) : c)), 423);
    await page.reload(); await page.getByText("Sent. Waiting for the assistant.").waitFor();

    // It is not handed back over answers the assistant has not read.
    add(s, { questions: [pick("early")] }); await page.locator('#map [data-q="early"]').waitFor(); assert.ok(await page.locator("#send").isDisabled());
    const got = await wait(s, 8), note = got.match(/- `(\w+)` \(note on Group size\): Two are remote/)[1]; assert.match(got, /page is locked/);
    assert.match(await wait(s, 5), /nothing can come/);
    add(s, { questions: [pick("held")] }, "--hold"); await page.locator('#map [data-q="held"]').waitFor(); assert.ok(await page.locator("#send").isDisabled());
    add(s, { replies: [{ to: note, ...words("reply") }], questions: [pick("remote", { from: note })] });

    await page.getByText("The assistant replied.").waitFor(); assert.equal(await page.locator("#send").isDisabled(), false); await snap(page, "handed-back");
    await page.locator("#turn").getByRole("button", { name: "remote" }).click(); await page.locator("#q-remote .from").getByText("Two are remote").waitFor();
    // The answered ones are gone from the steps, and one press away.
    const ids = async () => page.locator("#form .q").evaluateAll((l) => l.length); assert.ok(await ids());
    const walk = async () => { while (await page.locator("#back").isEnabled()) await page.locator("#back").click(); const seen = []; for (;;) { const id = await page.locator("#form .q:not([hidden])").getAttribute("id"); seen.push(id); if ((await page.locator("#next").innerText()) !== "Next") return seen; await page.locator("#next").click(); } };
    let seen = await walk(); assert.ok(!seen.includes("q-format") && !seen.includes("q-people") && seen.includes("q-remote"), seen.join());
    assert.equal(await page.locator('#map [data-q="format"]').count(), 1); // still there: it opened a question that is not answered
    await page.getByRole("button", { name: "Show answered (2)" }).click(); seen = await walk(); assert.ok(seen.includes("q-format") && seen.includes("q-people")); await page.getByRole("button", { name: "Hide answered" }).click();
    await (await to(page, "people")).locator(".talk").getByText(/(Plain|Balanced) reply\./).waitFor();
    // unlock hands it back with nothing to add.
    await page.locator("#send").click(); await wait(s, 8); assert.match(qa("unlock", s), /can answer again/); await page.getByText("Sent. Waiting").waitFor({ state: "detached" });
    await page.done().catch((e) => { if (!/423/.test(e.message)) throw e; });
  } finally { qa("stop", s); }
});

test("the assistant can rewrite, replace, move and remove questions, and clear or set what was entered; the user sees it and can put it back", async () => {
  const s = session("edits", "form"), page = await open(qa("start", s, "--port", "0").trim());
  try {
    add(s, { questions: [pick("one"), pick("two"), pick("three")] }); await page.locator('#map [data-q="three"]').waitFor();
    for (const id of ["one", "two", "three"]) await (await to(page, id)).getByLabel("Alpha").check();
    const x = await to(page, "people"); await x.getByRole("spinbutton").fill("24"); await x.getByRole("button", { name: "Add a note" }).click(); await x.getByPlaceholder("Side note on this question").fill("Old words"); await x.getByRole("button", { name: "Save note" }).click();
    await page.locator("#send").click(); const note = (await wait(s, 8)).match(/- `(\w+)` \(note on/)[1];
    // Mistakes change nothing.
    const was = readFileSync(s, "utf8"); assert.match(refuses(s, { remove: { questions: ["nope"] }, clear: ["zip"], set: { one: "z", people: "" }, order: { questions: ["gone"] }, replies: [{ to: "ghost", ...words("r") }], questions: [pick("new", { from: "ghost" })] }), /no questions "nope"[\s\S]*reply to "ghost"[\s\S]*from names "ghost"[\s\S]*no questions "gone"[\s\S]*"zip"[\s\S]*no option "z"[\s\S]*use clear/); assert.equal(readFileSync(s, "utf8"), was);
    add(s, { why: "The plan changed.", remove: { questions: ["three"] }, clear: ["people", note], set: { two: "b" },
      questions: [{ id: "one", title: "Pick again?", options: [{ id: "c", label: "Gamma" }, { id: "b", label: "Beta" }] }, pick("four", { before: "one" })], order: { questions: ["two"] } });
    await page.getByText("The assistant replied.").waitFor();
    const S = JSON.parse(readFileSync(s, "utf8")), ids = S.questions.map((q) => q.id); assert.equal(ids[0], "two"); assert.equal(ids.indexOf("four"), ids.indexOf("one") - 1); assert.ok(!ids.includes("three"));
    await eventually(async () => { const a = JSON.parse(readFileSync(s.replace(".json", ".answers.json"), "utf8")); assert.equal(a.answers.people.value, undefined); assert.equal(a.answers.one.value, undefined); assert.equal(a.answers.three, undefined); assert.equal(a.answers.two.value, "b"); assert.equal(a.notes.length, 0); });
    const one = await to(page, "one"); await one.getByText("Pick again?").waitFor(); await one.getByText("The assistant cleared your answer “Alpha”.").waitFor(); assert.equal(await one.getByRole("button", { name: "Put it back" }).count(), 0); // Alpha is no longer offered
    const people = await to(page, "people"); await people.getByText("The assistant removed your words “Old words”.").waitFor(); await snap(page, "edited"); await people.getByRole("button", { name: "Put it back" }).click(); assert.equal(await people.getByRole("spinbutton").inputValue(), "24");
    await (await to(page, "two")).getByText("The assistant set this to “Beta”. It was “Alpha”.").waitFor(); assert.match(qa("read", s), /Pick two\?\*\* \(`two`\): Beta \(set by the assistant\)/);
    // A cleared answer stays cleared, also for a page that remembers it.
    await page.reload(); assert.equal(await (await to(page, "one")).locator("input:checked").count(), 0); assert.equal(await page.locator('#map [data-q="three"]').count(), 0);
    await page.done();
  } finally { qa("stop", s); }
});

test("the map grows out of what the user says: a comment, and the questions it led to", async () => {
  const s = session("grown", "form"), page = await open(qa("start", s, "--port", "0").trim());
  try {
    const say = async (id, text) => { const x = await to(page, id); await x.getByRole("button", { name: "Add a note" }).click().catch(() => {}); if (!(await x.getByPlaceholder("Side note on this question").isVisible())) await x.getByRole("button", { name: "Add a note" }).click(); await x.getByPlaceholder("Side note on this question").fill(text); await x.getByRole("button", { name: "Save note" }).click(); };
    await (await to(page, "format")).getByLabel("Planning the year").check(); await say("format", "But what about the remote people?"); await page.locator("#send").click();
    const id = (await wait(s, 8)).match(/- `(\w+)` \(note on/)[1]; add(s, { questions: [pick("remote", { from: id }), pick("setup", { from: { to: "format", why: "It decides the room." } }), pick("chat", { from: { text: "Said in chat" } })] });
    await (await to(page, "remote")).getByLabel("Beta").check(); await say("remote", "They need a camera"); await page.locator("#send").click();
    const id2 = (await wait(s, 8)).match(/- `(\w+)` \(note on remote/)[1]; add(s, { questions: [pick("camera", { from: id2 })], clear: [id] });
    await page.locator('#map [data-q="camera"]').waitFor(); await page.locator("#tabs").getByRole("button", { name: "Map" }).click(); await snap(page, "tree");
    // format > its note > remote > its note > camera, and the note still shows after it was cleared.
    const path = await page.locator('#big [data-n="camera"]').evaluate((e) => { const out = []; for (let li = e.closest("li").parentElement.closest("li"); li; li = li.parentElement.closest("li")) out.push(li.firstElementChild.dataset.n || li.firstElementChild.innerText.split("\n").pop()); return out; });
    assert.deepEqual(path, ["They need a camera", "remote", "But what about the remote people?", "format"]);
    // One that came from the answer itself hangs from the question, not from an option nobody took.
    assert.equal(await page.locator('#big [data-n="setup"]').evaluate((e) => e.closest("li").parentElement.closest("li").firstElementChild.dataset.n), "format");
    assert.equal(await page.locator('#big [data-n="chat"]').evaluate((e) => { const up = e.closest("li").parentElement.closest("li"); return up.innerText.includes("Said in chat") && !up.parentElement.closest("li"); }), true);
    await page.locator('#big [data-n="setup"]').click(); await page.locator("#q-setup .from").getByText("It decides the room.").waitFor();
    const out = join(dirname(s), "out"); qa("spec", s, "-o", out); const m = readFileSync(join(out, "decision-map.md"), "utf8"); assert.match(m, /\*\*Purpose\*\*[\s\S]*“But what about the remote people\?”\n +- \*\*remote\*\*[\s\S]*“They need a camera”\n +- \*\*camera\*\*/); assert.match(readFileSync(join(out, "decisions/01-shape.md"), "utf8"), /Asked because of a remark on remote: “They need a camera”/);
    await page.done();
  } finally { qa("stop", s); }
});

test("the server refuses other sites and missing tokens", async () => {
  const s = session("guard", "form"), url = new URL(qa("start", s, "--port", "0").trim());
  try {
    const code = (path, headers = {}) => new Promise((r) => get({ host: "127.0.0.1", port: url.port, path, headers }, (x) => { x.resume(); r(x.statusCode); }));
    assert.equal(await code("/"), 403);
    assert.equal(await code(url.pathname + url.search, { host: "evil.example" }), 403);
    assert.equal(await code(url.pathname + url.search, { origin: "http://evil.example" }), 403);
    assert.equal(await code(url.pathname + url.search), 200);
  } finally { qa("stop", s); }
});

test("copy and paste: the copied text restores the session elsewhere", async () => {
  const s = session("copy", "ideas", unrated), page = await open(file(qa("build", s).trim()), { init: () => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.copied = t; } } }); } });
  await page.locator("#q-problem").getByLabel(/shelf is empty/).check();
  const idea = await to(page, "ideas");
  await idea.getByRole("group", { name: /Set a minimum/ }).getByRole("button", { name: "Keep" }).click();
  await idea.getByRole("group", { name: /supplier/ }).getByRole("button", { name: "Drop" }).click();
  await idea.getByPlaceholder("Add your own idea").fill("Label <b>shelves</b>"); await page.keyboard.press("Enter"); await idea.getByRole("group", { name: "Label <b>shelves</b>" }).getByRole("button", { name: "Keep" }).click();
  assert.deepEqual(await page.locator("#map li.o.on").allInnerTexts(), ["The shelf is empty when we need a part", "Set a minimum for the 20 parts that stop a line", "Label <b>shelves</b>"]);
  await snap(page, "ideas");
  await page.getByRole("button", { name: "Copy for the chat" }).click();
  const text = join(dirname(s), "pasted.txt"); writeFileSync(text, `here you go\n${await page.evaluate("window.copied")}`);
  const got = qa("read", s, "--answers", text);
  assert.ok(got.includes("Keep: Set a minimum for the 20 parts that stop a line, Label <b>shelves</b>; Drop: Let the supplier"), got);
  await page.done();
  const again = await open(file(qa("build", s, "--answers", text, "-o", join(dir, "again.html")).trim()));
  await (await to(again, "ideas")).getByText("Label <b>shelves</b>").waitFor();
  assert.equal(await (await to(again, "problem")).locator("input").first().isChecked(), true); await again.done();
});

test("the board: notes are added, dragged into named groups, moved by list, marked with a reason, and reach the map and the spec", async () => {
  const s = session("board", "ideas", unrated), page = await open(file(qa("build", s).trim()), { height: 1400 }), x = await to(page, "ideas"), note = (n) => x.locator(".stick").filter({ hasText: n }), pile = (i) => x.locator(".piles .pile").nth(i), labels = (l) => l.locator(".stick > b").allInnerTexts();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("qa:fewer-stockouts")).answers.ideas);
  // Drop on "New group" makes one and waits for its name; more notes join, before or after another.
  await note("Scan a code").dragTo(x.locator(".newpile")); await page.keyboard.type("Better counts"); await note("Set a minimum").dragTo(pile(0).locator(".stick"), { targetPosition: { x: 20, y: 8 } });
  assert.deepEqual(await labels(pile(0)), ["Set a minimum for the 20 parts that stop a line", "Scan a code when you take a part"]);
  // By list: a new group, back out, and the name shows in the lists.
  await note("supplier fill").getByRole("combobox").selectOption({ label: "New group…" }); await pile(1).getByRole("textbox").first().fill("Someone else does it"); await note("plant next door").getByRole("combobox").selectOption({ label: "In: Someone else does it" }); await note("Scan a code").getByRole("combobox").selectOption({ label: "Not grouped" });
  assert.equal(await note("Scan a code").getByRole("combobox").evaluate((e) => document.activeElement === e), true); await note("Scan a code").dragTo(pile(0).getByRole("textbox").first());
  // Your own: one, a pasted list, an edit, a picture, a removal.
  const own = x.getByPlaceholder("Add your own idea"); await own.fill("Colour the bins"); await page.keyboard.press("Enter"); assert.equal(await own.evaluate((e) => document.activeElement === e), true);
  await own.evaluate((el) => { const d = new DataTransfer(); d.setData("text/plain", "- Lend parts out\n- Repair old ones"); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); });
  await note("Repair old ones").getByRole("button", { name: /^Remove/ }).click(); await note("Lend parts out").getByRole("button", { name: /^Edit/ }).click(); await page.keyboard.type("Borrow | lend parts"); await page.keyboard.press("Enter"); await note("Borrow | lend").waitFor(); assert.equal(await x.locator(".stick.mine").count(), 2);
  await paste(page, '#q-ideas .stick.mine select', [["bins.png", "image/png", PNG]]); await note("Colour the bins").locator(".clip").getByText("bins.png").waitFor();
  await note("Set a minimum").getByRole("button", { name: "Keep" }).click(); await note("Set a minimum").getByPlaceholder("Why? (optional)").fill("Free and fast"); await note("supplier fill").getByRole("button", { name: "Drop" }).click(); await note("Colour the bins").getByRole("button", { name: "Maybe" }).click();
  await x.getByText("8 notes: 1 to keep, 1 maybe, 1 dropped.").waitFor(); await page.locator("#map li.o.on").getByText("Better counts").waitFor(); await snap(page, "board");
  // Undoing a group keeps its notes; everything survives a reload.
  await pile(1).getByRole("button", { name: /^Undo group/ }).click(); assert.equal(await x.locator(".pile.loose .stick").filter({ hasText: "supplier fill" }).count(), 1); await page.reload(); await to(page, "ideas"); assert.deepEqual(await labels(pile(0)), ["Set a minimum for the 20 parts that stop a line", "Scan a code when you take a part"]);
  const a = join(dirname(s), "a.json"); writeFileSync(a, await page.evaluate(() => localStorage.getItem("qa:fewer-stockouts"))); const got = qa("read", s, "--answers", a);
  for (const t of ['Set a minimum for the 20 parts that stop a line (keep, group "Better counts"). Why: Free and fast', "Borrow | lend parts (no mark, added by the user)", "Let the supplier fill the shelf (drop)", "Colour the bins)"]) assert.ok(got.includes(t), `${t}\n${got}`);
  const f = await spec(page, "decisions/02-board.md"); await f.getByRole("cell", { name: "Borrow | lend parts (yours)" }).waitFor(); await f.getByRole("cell", { name: "Free and fast" }).waitFor(); assert.equal((await saved()).value["mine-x"], undefined); await page.done();

  // On a phone and in dark: nothing sticks out, and the lists do the moving.
  const small = await open(file(qa("build", s).trim()), { width: 360, height: 780, colorScheme: "dark", hasTouch: true, isMobile: true }); const y = await to(small, "ideas"); await y.locator(".stick").first().getByRole("combobox").selectOption("+"); await small.keyboard.type("One"); assert.ok(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await snap(small, "board-360"); await small.done();
});

test("a shared page: several people on the network fill one board at once, and only this computer sends it", async (t) => {
  const lan = Object.values(networkInterfaces()).flat().find((x) => x.family === "IPv4" && !x.internal)?.address; if (!lan) return t.skip("this computer has no network address");
  const s = session("shared", "ideas", unrated), url = qa("start", s, "--port", "0").trim(), far = url.replace("127.0.0.1", lan), port = new URL(url).port;
  const code = (host, path, headers = {}, body) => new Promise((ok, no) => { const r = request({ host, port, path, headers, method: body ? "POST" : "GET" }, (x) => { x.resume(); ok(x.statusCode); }); r.on("error", no); r.end(body); });
  try {
    await assert.rejects(code(lan, "/"), /ECONNREFUSED/);
    const host = await open(url); await to(host, "ideas");
    // Sharing what is already open keeps the link, and the open page carries on.
    const out = qa("start", s, "--share", lan); assert.ok(out.includes(url) && out.includes(far), out); assert.equal(qa("start", s).trim(), out.trim());
    const q = new URL(url).search; assert.equal(await code(lan, "/"), 403); assert.equal(await code(lan, `/${q}`, { host: `evil.example:${port}` }), 403); assert.equal(await code(lan, `/${q}`, { origin: "http://evil.example" }), 403); assert.equal(await code(lan, `/${q}`), 200);
    await host.reload(); const x = await to(host, "ideas"), guest = await open(far, { width: 1500 }), y = await to(guest, "ideas"), note = (z, n) => z.locator(".stick").filter({ hasText: n }), add = async (p, z, text) => { await z.getByPlaceholder("Add your own idea").fill(text); await p.keyboard.press("Enter"); };
    // The test's own browser is on this computer; play a guest by turning its part off.
    await guest.route((u) => u.pathname === "/", async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace('"host":true', '"host":false') }); }); await guest.reload(); await to(guest, "ideas");
    await guest.getByLabel("Your name").fill("Ana"); await guest.keyboard.press("Tab"); assert.equal(await guest.locator("#send").isVisible(), false); assert.equal(await host.locator("#send").isVisible(), true);
    // The very first note from each, at the same moment: neither is lost.
    await Promise.all([add(host, x, "Label the shelves"), add(guest, y, "Weekly walk")]);
    for (const [z, mine, other, who] of [[x, "Label the shelves", "Weekly walk", "Ana"], [y, "Weekly walk", "Label the shelves", "Host"]]) { await note(z, mine).getByText("Yours").waitFor(); await note(z, other).locator(".who").getByText(new RegExp(`^${who}`)).waitFor(); assert.equal(await z.locator(".stick").count(), 8); }
    assert.equal(await note(y, "Label the shelves").getByRole("button", { name: /^Remove/ }).count(), 0);
    // Someone else's change does not disturb what is being typed; it shows once the box is left.
    await note(x, "Scan a code").getByRole("button", { name: "Keep" }).click(); const why = note(x, "Scan a code").getByPlaceholder("Why? (optional)"); await why.focus(); await host.keyboard.type("The count ");
    await note(y, "Weekly walk").getByRole("combobox").selectOption("+"); await guest.keyboard.type("Look more often"); await note(y, "supplier fill").getByRole("button", { name: "Drop" }).click(); await eventually(async () => assert.match(await host.locator("#map").innerText(), /Look more often/));
    await host.keyboard.type("is right"); assert.equal(await why.inputValue(), "The count is right"); assert.equal(await x.getByText("Ana: drop").count(), 0); await host.keyboard.press("Tab"); await note(x, "supplier fill").getByText("Ana: drop").waitFor(); assert.equal(await note(x, "supplier fill").getAttribute("data-v"), ""); assert.equal(await note(y, "supplier fill").getAttribute("data-v"), "drop"); assert.equal(await note(y, "Scan a code").getAttribute("data-v"), ""); assert.equal(await why.inputValue(), "The count is right");
    // An ordinary question follows too, and marking a board is not a change of mind.
    await (await to(guest, "problem")).getByLabel(/nobody finds it/).check(); await eventually(async () => assert.equal(await host.locator("#q-problem").getByLabel(/nobody finds it/).isChecked(), true)); assert.equal(await x.getByText(/^Changed from/).count(), 0);
    // A guest who drops off the network keeps working, and both sides' changes survive.
    await to(guest, "ideas"); await guest.context().setOffline(true); await add(guest, y, "Written on the train"); await add(host, x, "Written at the desk"); await guest.context().setOffline(false); await add(guest, y, "Back again");
    for (const z of [x, y]) for (const n of ["Written on the train", "Written at the desk", "Back again"]) await note(z, n).waitFor();
    await guest.reload(); await to(guest, "ideas"); assert.equal(await y.locator(".stick").count(), 11);
    await (y.page()).getByRole("button", { name: "Add a note" }).locator("visible=true").click(); await y.getByLabel(/^Add a note/).fill("Ask the night shift"); await y.getByRole("button", { name: "Save note" }).click(); await x.getByText("Side note, Ana").waitFor(); await snap(guest, "shared");
    // Junk that reaches the server changes nothing it should not.
    const post = (ops) => code(lan, `/api/answers${q}`, {}, JSON.stringify({ session: "fewer-stockouts", ops })); assert.equal(await post([{ p: ["__proto__", "x"], v: 1 }, { p: ["session"], v: "other" }, { p: ["answers", "gone", "value"], v: 1 }]), 200); assert.equal(await post([{ p: ["notes"], v: "none" }]), 400); assert.equal(await code(lan, `/api/answers${q}`, {}, "{"), 400);
    await host.locator("#send").click(); const got = await wait(s, 8);
    for (const w of ["anyone with the link may have written", 'Weekly walk (no mark, group "Look more often", added by Ana)', "Label the shelves (no mark, added by Host)", "The count is right", "Let the supplier fill the shelf (no mark). Ana: drop", "Ask the night shift (on: Which ideas are worth a closer look?) (from Ana)"]) assert.ok(got.includes(w), `${w}\n${got}`);
    await host.context().close(); await guest.context().close();
  } finally { qa("stop", s); }
  await eventually(() => assert.rejects(code(lan, "/"), /ECONNREFUSED/)); assert.match(fails("start", s, "--share", "203.0.113.9"), /not an address of this computer/);
});

// Ratings as an assistant would send them: every idea once, best first.
const rating = (to, ids, best) => ({ to, summary: "Start small.", groups: [{ name: "Start now", ideas: [{ id: best, score: 5, why: "Free, and it shows within a week.", pick: true }] }, { name: "Later", ideas: ids.filter((i) => i !== best).map((id) => ({ id, score: 2, why: "Needs money first." })) }] });

test("a board: list first, the assistant rates, sorts and groups, then the user marks and decides", async () => {
  const s = session("rated", "ideas"), page = await open(qa("start", s, "--port", "0").trim(), { height: 1100 });
  try {
    await page.locator("#q-problem").getByLabel(/shelf is empty/).check(); const x = await to(page, "ideas"), note = (n) => x.locator(".stick").filter({ hasText: n }), own = x.getByPlaceholder("Add your own idea"), state = () => page.locator('#map [data-q="ideas"]');
    // Listing: nothing to judge or group yet.
    assert.equal(await x.getByRole("button", { name: "Keep" }).count(), 0); assert.equal(await x.locator("select").count(), 0); assert.equal(await x.getByRole("radiogroup").count(), 0); await own.fill("Colour the bins"); await page.keyboard.press("Enter"); await snap(page, "rate-1-list");
    await x.getByRole("button", { name: "Send for rating" }).click(); await x.getByText(/show up here by themselves/).waitFor();
    const got = await wait(s, 8), to1 = got.match(/request `(\w+)`/)[1], ids = [...got.matchAll(/^- `([\w-]+)` /gm)].map((m) => m[1]); assert.match(got, /waits for you to rate/); assert.match(got, /shelf is empty/); assert.match(got, /Colour the bins \(added by the user\)/); assert.equal(ids.length, 7); assert.match(await wait(s, 0), /Nothing new/);
    const send = (r) => { const p = join(dirname(s), "r.json"); writeFileSync(p, JSON.stringify({ reviews: [r] })); return p; }, mine = ids.find((i) => i.startsWith("mine-"));
    assert.match(fails("add", s, send(rating(to1, ids.slice(1), "kit"))), /is missing/); assert.match(fails("add", s, send(rating("zz", ids, "kit"))), /no board asked/); const high = rating(to1, ids, "kit"); high.groups[1].ideas[0].score = 9; assert.match(fails("add", s, send(high)), /1 to 5/);
    // Something typed while the ratings come in stays.
    await own.focus(); await page.keyboard.type("Half an id"); qa("add", s, send(rating(to1, ids, mine)));
    const first = x.locator(".piles .pile").first(); await first.getByText("Colour the bins").waitFor(); assert.equal(await first.getByRole("textbox").first().inputValue(), "Start now"); await first.getByText("Rated 5 of 5").waitFor(); await first.getByText("Recommended").waitFor(); await x.getByText("Start small.").waitFor(); assert.equal(await own.inputValue(), "Half an id");
    // Deciding: the user's marks are their own, and only a final choice settles it.
    assert.equal(await x.locator('[aria-pressed="true"]').count(), 0); await x.getByText(/Mark the ideas you would keep/).waitFor(); await note("Scan a code").getByRole("button", { name: "Keep" }).click(); await note("Colour the bins").getByRole("button", { name: "Keep" }).click(); await note("supplier fill").getByRole("button", { name: "Drop" }).click();
    assert.equal(await x.getAttribute("data-state"), "open"); const pick = x.getByRole("radiogroup", { name: "Final choice" }); assert.equal(await pick.getByRole("radio").count(), 2); await pick.getByLabel("Scan a code when you take a part").check(); assert.equal(await x.getAttribute("data-state"), "done"); await snap(page, "rate-2-decide");
    // Dropping the choice opens it again; a moved note stays where the user put it.
    await note("Scan a code").getByRole("button", { name: "Drop" }).click(); assert.equal(await x.getAttribute("data-state"), "open"); await note("Scan a code").getByRole("button", { name: "Keep" }).click(); await pick.getByLabel("Scan a code when you take a part").check(); await note("Share stock").getByRole("combobox").selectOption({ label: "In: Start now" });
    await page.waitForTimeout(400); await page.reload(); await to(page, "ideas"); assert.equal(await first.locator(".stick").count(), 2);
    // A late idea can be sent again.
    await own.fill("Lend parts out"); await page.keyboard.press("Enter"); await x.getByText("1 new idea not rated yet").waitFor(); await note("Lend parts out").getByText("Not rated yet").waitFor(); await x.getByRole("button", { name: "Rate them again" }).click(); const again = await wait(s, 8), ids2 = [...again.matchAll(/^- `([\w-]+)` /gm)].map((m) => m[1]); assert.equal(ids2.length, 8); qa("add", s, send(rating(again.match(/request `(\w+)`/)[1], ids2, "scan"))); await first.getByText("Scan a code").waitFor(); assert.equal(await note("Lend parts out").getByText("Rated 2 of 5").count(), 1); assert.equal(await pick.getByLabel("Scan a code when you take a part").isChecked(), true);
    await page.locator("#send").click(); assert.match(await wait(s, 8), /Final choice: Scan a code when you take a part; Keep:/); const f = await spec(page, "decisions/02-board.md"); await f.getByText(/5 of 5, recommended/).waitFor(); await page.done();
  } finally { qa("stop", s); }
});

test("a long group name shows in full, on a phone too, and in a browser that cannot size the box itself", async () => {
  const long = "Bigger changes that need the whole team to agree first", s = session("names", "ideas"), url = file(qa("build", s).trim());
  for (const [width, old] of [[1280, false], [1280, true], [390, true]]) {
    const page = await open(url, { width, init: [(o) => { if (o) { const f = CSS.supports.bind(CSS); CSS.supports = (...a) => a[0] !== "field-sizing" && f(...a); } window.claude = { use: async (n) => (n === "sample" ? { json: async (t) => ({ summary: "S", groups: [{ name: "Bigger changes that need the whole team to agree first", ideas: [...t.matchAll(/"id":"([\w-]+)","idea"/g)].map((m, i) => ({ id: m[1], score: 3, why: "w", pick: !i })) }] }) } : null) }; }, old] });
    const x = await to(page, "ideas"); await x.getByRole("button", { name: "Send for rating" }).click(); const name = x.getByLabel("Name of group 1"), whole = () => eventually(async () => assert.ok(await name.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth), `cut off at ${width}`));
    await name.waitFor(); assert.equal(await name.inputValue(), long); await whole(); if (!old) await snap(page, "names"); const tall = (await name.boundingBox()).height;
    await name.fill("Later"); await whole(); assert.ok((await name.boundingBox()).height < tall || width < 500); await name.press("Enter"); assert.equal(await name.inputValue(), "Later"); assert.equal(await name.evaluate((e) => document.activeElement === e), false); await page.done();
  }
});

test("a board is rated inside a Claude artifact, or by pasting where there is no way back", async () => {
  const s = session("rated2", "ideas"), url = file(qa("build", s).trim());
  const page = await open(url, { init: () => { window.claude = { use: async (n) => (n === "sample" ? { json: async (t) => { window.asked = t; const ids = [...t.matchAll(/"id":"([\w-]+)","idea"/g)].map((m) => m[1]); return { summary: "S", groups: [{ name: "All", ideas: ids.map((id, i) => ({ id, score: i ? 2 : 5, why: "w".repeat(200), pick: !i })) }] }; } } : null) }; } });
  let x = await to(page, "ideas"); await x.getByRole("button", { name: "Send for rating" }).click(); await x.getByText("Rated 5 of 5").waitFor(); assert.equal(await x.getByText("Rated 2 of 5").count(), 5); assert.match(await page.evaluate("window.asked"), /Choose the one idea/); await page.done();
  const plain = await open(url, { width: 390, init: () => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.copied = t; } } }); } }); x = await to(plain, "ideas"); await x.getByRole("button", { name: "Send for rating" }).click(); const box = x.getByLabel("Ratings from the chat"); await box.waitFor();
  const text = await plain.evaluate("window.copied"), id = text.match(/request `(\w+)`/)[1], ids = [...text.matchAll(/^- `([\w-]+)` /gm)].map((m) => m[1]); await box.fill("no"); await x.getByRole("button", { name: "Show the ratings" }).click(); await x.getByText(/not the whole reply/).waitFor();
  await box.fill("Here:\n```json\n" + JSON.stringify({ reviews: [rating(id, ids, "kit")] }) + "\n```"); await x.getByRole("button", { name: "Show the ratings" }).click(); await x.locator(".piles .pile").first().getByText("Pack parts into kits").waitFor(); assert.ok(await plain.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await plain.done();
});

test("wait prints only what is new, so a long session stays cheap for the agent", async () => {
  const s = session("lean", "ideas"), at = s.replace(".json", ".answers.json"), id = "fewer-stockouts"; let rev = 0;
  const say = (more) => writeFileSync(at, JSON.stringify({ v: 1, session: id, rev: ++rev, tone: "plain", answers: {}, notes: [], asks: [], files: [], ...more }));
  const a = { problem: { value: "empty" }, success: { value: "No line stops in March" } }, notes = [{ id: "n1", kind: "note", text: "Ask the night shift" }];
  say({ answers: a, notes, sent: { rev: 1 } }); const first = await wait(s, 2); assert.match(first, /No line stops in March/); assert.match(first, /night shift/);
  // A question on the way: that question alone.
  const asks = [{ id: "k1", q: "limit", text: "Which budget?" }]; say({ answers: a, notes, asks, sent: { rev: 1 } }); const ask = await wait(s, 2); assert.match(ask, /`k1` on `limit`: Which budget\?/); assert.doesNotMatch(ask, /March|night shift/);
  // The next answers: the one that changed, what was added, and what was taken back.
  say({ answers: { ...a, success: { value: "Fewer rush orders" } }, notes: [], asks, sent: { rev: 3 } }); const next = await wait(s, 2);
  assert.match(next, /Fewer rush orders/); assert.match(next, /No longer there\n\n- Ask the night shift/); assert.doesNotMatch(next, /shelf is empty|March/); assert.ok(next.length < first.length); assert.match(qa("read", s), /shelf is empty/);
});

test("the page as downloaded takes questions pasted from a chat that cannot run code", async () => {
  const page = await open(pathToFileURL(join(root, "skills/interactive-qa/templates/qa-session.html")).href), box = page.getByLabel("Questions from the chat"), go = page.getByRole("button", { name: "Start" });
  await box.fill('{"v":1,"id":"x"'); await go.click(); await page.getByText(/not a complete set/).waitFor();
  await box.fill("Here you go:\n```json\n" + readFileSync(join(root, "skills", samples.ideas), "utf8") + "\n```"); await go.click();
  await page.locator("#q-problem").getByLabel(/shelf is empty/).check(); await page.reload(); assert.equal(await page.locator("#q-problem").getByLabel(/shelf is empty/).isChecked(), true); assert.equal(await page.locator("#send").innerText(), "Copy for the chat"); await page.done();
});

test("works where storage and the clipboard are blocked, as in a sandboxed preview", async () => {
  const s = session("blocked", "form"), built = readFileSync(qa("build", s).trim(), "utf8"), page = await open("about:blank");
  await page.evaluate((html) => { const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts"); f.style.cssText = "width:900px;height:800px"; f.srcdoc = html; document.body.append(f); }, built);
  const f = page.frameLocator("iframe"); await f.locator('#next').click(); await f.locator("#next").click(); await f.locator("#q-people input").fill("12");
  await f.getByRole("button", { name: "Copy for the chat" }).click();
  await f.getByLabel("Text to copy").waitFor(); assert.match(await f.getByLabel("Text to copy").inputValue(), /12 people/);
});

// Paste as the browser delivers it: files, and the text that came with them.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const paste = (page, on, files, text = "") => page.locator(on).first().evaluate((el, [files, text]) => { const d = new DataTransfer(); for (const [n, t, b] of files) d.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], n, { type: t })); if (text) d.setData("text/plain", text); return el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, [files, text]);
// Uploads take a moment, as on a busy computer: the page must cope with being used meanwhile.
const slow = (page) => page.route(/\/api\/files\//, async (r) => { if (r.request().method() === "POST") await new Promise((ok) => setTimeout(ok, 300)); await r.continue(); });
const added = (page) => eventually(async () => { assert.equal(await page.locator(".clip [role=status]").count(), 0); assert.doesNotMatch(await page.locator("#count").innerText(), /^Adding/); });
const b64 = (t) => Buffer.from(t).toString("base64");

test("attachments over the local server: pasted, dropped and chosen, kept on disk and copied into the spec", async () => {
  const s = session("attach", "app"), url = qa("start", s, "--port", "0").trim(), page = await open(url), store = s.replace(".json", ".files"); await slow(page);
  try {
    let x = await to(page, "outcome"); await paste(page, "body", [["image.png", "image/png", PNG]]); await x.getByText("Pasted image 1.png").waitFor();
    await page.locator("#count").getByText("File attached to this question.").waitFor(); await eventually(async () => assert.ok(await x.locator(".clip").evaluate((e) => e.getBoundingClientRect().bottom <= document.querySelector("footer").getBoundingClientRect().top)));
    await x.locator(".clip img").evaluate((i) => i.decode());
    const chosen = page.waitForEvent("filechooser"); await x.getByRole("button", { name: "Attach a file", exact: true }).click(); await (await chosen).setFiles([{ name: "../../evil name.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n") }, { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(3e6, 7) }]);
    await x.getByText("clip.mp4").waitFor(); await x.getByText("2.9 MB").waitFor(); assert.equal(await x.locator(".clip").count(), 3);
    // Text copied from a spreadsheet brings a picture along: in a text box the text wins. A copied file brings only its own name.
    const box = "#q-outcome .qside textarea"; assert.equal(await paste(page, box, [["image.png", "image/png", PNG]], "one\ttwo"), true); assert.equal(await paste(page, box, [["plan.pdf", "application/pdf", b64("%PDF")]], "plan.pdf"), false); await x.locator(".dr").first().getByText("plan.pdf").waitFor();
    await x.getByRole("button", { name: "Remove plan.pdf" }).click(); await eventually(async () => assert.equal(readdirSync(store).length, 3));
    // Dropped on the next question; pasted on one mockup; on the whole session.
    await to(page, "device"); await page.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(["hello"], "Pasted.txt")); document.body.dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true })); }); await page.locator("#q-device").getByText("Pasted.txt").waitFor();
    x = await to(page, "home"); await x.locator(".shot").first().click(); await paste(page, "#zoom", [["image.png", "image/png", PNG]]); await page.locator("#zoom .clip").getByText("Pasted image 2.png").waitFor(); 
    // The mockup has the focus after a click in it: a paste there still arrives.
    const inside = page.locator("#sheet iframe").contentFrame().locator("body"); await inside.getByText("Torque drifting").waitFor(); await inside.evaluate((el, b) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "in.png", { type: "image/png" })); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, PNG);
    await page.locator("#zoom .clip").getByText("in.png").waitFor(); if (shots) await page.screenshot({ path: join(shots, "attach-mock.png") }); await page.locator("#zoom").getByRole("button", { name: "Remove in.png" }).click(); await page.locator("#zoom .done").click();
    await page.getByRole("button", { name: "Side note" }).click(); await paste(page, "#nt", [["site.txt", "text/plain", b64("x")]]); await page.locator("#notes .clip").getByText("site.txt").waitFor(); await page.locator("#notes").getByRole("button", { name: "Cancel" }).click();
    await added(page); await page.reload(); x = await to(page, "outcome"); await x.locator(".clip img").evaluate((i) => i.decode()); await snap(page, "attach");
    await x.getByRole("button", { name: "Open Pasted image 1.png" }).click(); await page.locator("#copy img").waitFor(); await page.locator("#copy").getByRole("button", { name: "Close" }).click();
    await added(page); await page.getByRole("button", { name: "Send answers" }).click(); const got = await wait(s, 8);
    assert.match(got, /\*\*Pasted-image-1\.png\*\* \(image\/png, 1 KB\) \(on: What should get better first\?, the answer\): `.*session\.files[\\/]\w+-Pasted-image-1\.png`/); assert.match(got, /Pasted-image-2\.png.*, Plant at a glance\)/); assert.match(got, /\*\*evil-name\.csv\*\*/); assert.match(got, /\*\*site\.txt\*\* \(text\/plain, 1 KB\) \(on: a note not saved yet\): /);
    const f = await spec(page, "decisions/01-purpose.md"); await f.getByRole("button", { name: "Pasted-image-1.png" }).click(); await f.locator("img").evaluate((i) => i.decode()); await snap(page, "attach-spec");
    const out = join(dirname(s), "out"); qa("spec", s, "-o", out); assert.deepEqual(readdirSync(join(out, "attachments")).sort(), ["Pasted-image-1.png", "Pasted-image-2.png", "Pasted.txt", "clip.mp4", "evil-name.csv", "site.txt"].sort()); assert.equal(readFileSync(join(out, "attachments/clip.mp4")).length, 3e6); assert.equal(existsSync(join(dirname(s), "..", "evil name.csv")), false);
    // The file route needs the token, gives parts of a film, and never opens an unknown type.
    const id = (n) => readdirSync(store).find((x) => x.endsWith(n)).split("-")[0], at = (n) => url.replace("/?", `/api/files/${id(n)}?`);
    assert.equal((await fetch(at("clip.mp4").replace(/t=.*/, "t=no"))).status, 403); const part = await fetch(at("clip.mp4"), { headers: { range: "bytes=10-19" } }); assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 10);
    assert.equal((await fetch(at(".csv"))).headers.get("content-disposition"), "attachment"); assert.match((await fetch(at(".png"))).headers.get("content-security-policy"), /^sandbox/); assert.equal((await fetch(url.replace("/?", "/api/files/..%2Fsession?"))).status, 404);
    await page.done();
  } finally { qa("stop", s); }
});

test("attachments say which field they were added in: an option, a note, an idea, a question, a part of a mockup", async () => {
  const s = session("fields", "app"), url = qa("start", s, "--port", "0").trim(), page = await open(url), pic = (n) => [[n, "image/png", PNG]]; await slow(page);
  try {
    let x = await to(page, "outcome"); const side = x.locator(".qside"), drawer = (n) => side.getByRole("button", { name: n, exact: true });
    // On an option: dropped there, then moved with the list on the file.
    await x.locator(".opt").nth(1).evaluate((el, b) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "opt.png", { type: "image/png" })); el.dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true })); }, PNG);
    const about = x.getByLabel("What opt.png is about"); await about.waitFor(); assert.match(await about.locator("option:checked").innerText(), /Work is planned/); await page.locator("#count").getByText("File attached to “Work is planned and shared out”.").waitFor();
    await about.selectOption({ label: "About: Reporting a fault is quick" }); await paste(page, "#t-outcome", pic("whole.png")); await x.getByLabel("What whole.png is about").waitFor();
    // In the sidebar: it sits in its box, then goes with what the box became.
    await drawer("Add a note").click(); await paste(page, "#q-outcome .drawer:not([hidden]) textarea", pic("note.png")); await side.locator(".dr").nth(1).getByText("note.png").waitFor(); await page.locator("#count").getByText("File attached to your note.").waitFor(); assert.equal(await x.locator(".clip").count(), 3);
    await side.getByPlaceholder(/Side note/).fill("Like the old board"); await side.getByRole("button", { name: "Save note" }).click(); await side.locator(".say").getByText("note.png").waitFor(); assert.equal(await side.locator(".dr .clip").count(), 0);
    await drawer("Another idea").click(); await paste(page, "#q-outcome .drawer:not([hidden]) textarea", pic("idea.png")); await side.locator(".dr").nth(2).getByText("idea.png").waitFor(); await side.getByRole("button", { name: "Save idea" }).click(); await side.locator(".say").getByText("idea.png").waitFor();
    await drawer("Ask about this").click(); await paste(page, "#q-outcome .drawer:not([hidden]) textarea", pic("ask.png")); await side.locator(".dr").nth(0).getByText("ask.png").waitFor(); await side.getByPlaceholder("What is unclear?").fill("Like this one?"); await side.getByRole("button", { name: "Ask", exact: true }).click(); await side.locator(".say").getByText("ask.png").waitFor(); await snap(page, "fields");
    // On a part of a mockup, on that screen, and on all of them. Cancel takes the file of an unsaved comment along.
    x = await to(page, "home"); await x.locator(".shot").first().click(); const z = page.locator("#zoom"), body = z.locator("#sheet iframe").contentFrame().locator("body"), part = () => body.getByText("Torque drifting").click();
    await part(); await paste(page, "#zoom .pop textarea", pic("gone.png")); await z.locator(".pop").getByText("gone.png").waitFor(); await z.locator(".pop").getByRole("button", { name: "Cancel" }).click();
    await part(); assert.equal(await z.locator(".pop .clip").count(), 0); await paste(page, "#zoom .pop textarea", pic("part.png")); await z.locator(".pop").getByText("part.png").waitFor(); if (shots) await page.screenshot({ path: join(shots, "fields-mock.png") }); await z.locator(".pop textarea").fill("Too small"); await z.locator(".pop").getByRole("button", { name: "Save" }).click(); await z.locator(".pins").getByText("(1 file)").waitFor();
    await paste(page, "#zoom .panel label:nth-of-type(1) textarea", pic("screen.png")); await z.getByText("screen.png").waitFor(); await z.getByLabel("Comment on all of them").evaluate((e) => { e.id = "all"; }); await paste(page, "#all", pic("all.png")); await z.getByText("all.png").waitFor(); await z.locator(".done").click();
    await page.getByRole("button", { name: "Side note" }).click(); await paste(page, "#nt", pic("loose.png")); await page.locator("#notes").getByText("loose.png").waitFor(); await page.locator("#count").getByText("Adding 1 file…").waitFor(); await page.locator("#nt").fill("For later"); await page.locator("#notes").getByRole("button", { name: "Save note" }).click();
    await added(page); await page.getByRole("button", { name: "Send answers" }).click(); await page.locator("#count").getByText(/^Sent/).waitFor(); const got = await wait(s, 8); qa("unlock", s); await page.getByText("Sent. Waiting").waitFor({ state: "detached" }); const on = (n) => (got.match(new RegExp(`\\*\\*${n}\\.png\\*\\* \\(.*?\\) \\(on: (.*)\\): `)) || [, "missing"])[1];
    const Q = "What should get better first?, ", H = JSON.parse(readFileSync(s)).questions.find((q) => q.id === "home").title;
    assert.deepEqual(["opt", "whole", "note", "idea", "ask", "gone", "part", "screen", "all", "loose"].map(on), [`${Q}Reporting a fault is quick`, `${Q}the answer`, `${Q}the note “Like the old board”`, `${Q}the idea “(See the attachment)”`, `${Q}the question asked, “Like this one?”`, "missing", `${H}, Plant at a glance, the comment on the part “Torque drifting”`, `${H}, Plant at a glance`, `${H}, all of the mockups`, "the note “For later”"]);
    const f = await spec(page, "decisions/01-purpose.md"); await f.getByText("note.png: the note “Like the old board”").waitFor(); await f.getByRole("button", { name: "note.png" }).click(); await f.getByText("Attached to First goal: the note “Like the old board”.").waitFor();
    // Removing a note removes its file.
    x = await to(page, "outcome"); await x.locator(".say", { hasText: "Like the old board" }).getByRole("button", { name: "Remove note", exact: true }).click(); await eventually(async () => assert.ok(!readdirSync(s.replace(".json", ".files")).some((n) => /-note\.png/.test(n)))); await page.done();
  } finally { qa("stop", s); }
});

test("what is changed while a save is on its way is kept, on a slow network", async () => {
  const s = session("late", "app"), page = await open(qa("start", s, "--port", "0").trim()), files = () => { try { return readdirSync(s.replace(".json", ".files")); } catch { return []; } };
  await page.route(/\/api\/answers/, async (r) => { await new Promise((ok) => setTimeout(ok, 700)); await r.continue(); });
  try {
    const x = await to(page, "outcome"), side = x.locator(".qside"); await side.getByRole("button", { name: "Add a note", exact: true }).click(); const box = side.getByPlaceholder(/Side note/), going = page.waitForRequest(/\/api\/answers/);
    await paste(page, "#q-outcome .drawer:not([hidden]) textarea", [["note.png", "image/png", PNG]]); await box.fill("Like the old board"); await going; await side.getByRole("button", { name: "Save note" }).click();
    await eventually(async () => { const a = JSON.parse(readFileSync(s.replace(".json", ".answers.json"))), f = a.files[0]; assert.equal(f.to, a.notes[0].id); assert.equal(f.field, undefined); });
    await page.waitForTimeout(300); assert.equal(files().length, 1); await side.locator(".say").getByText("note.png").waitFor(); await side.getByRole("button", { name: "Remove note", exact: true }).click(); await eventually(async () => assert.equal(files().length, 0)); await page.done();
  } finally { qa("stop", s); }
});

test("one press on Send counts once, on a slow network", async () => {
  const s = session("once", "think"), page = await open(qa("start", s, "--port", "0").trim());
  await page.route(/\/api\/answers/, async (r) => { await new Promise((ok) => setTimeout(ok, 500)); await r.continue(); });
  try {
    await (await to(page, "wrong")).getByLabel("Goods stand in the aisles").check(); await page.locator("#send").click(); await page.locator("#count").getByText(/^Sent/).waitFor(); assert.match(await wait(s, 8), /Goods stand/); qa("unlock", s); await page.getByText("Sent. Waiting").waitFor({ state: "detached" });
    await (await to(page, "nothing")).getByLabel("We lose orders").check(); await page.waitForTimeout(600); await (await to(page, "oldstock")).getByLabel("Very little").check(); await page.waitForTimeout(1800); assert.match(await wait(s, 0), /Nothing new/);
    await page.locator("#send").click(); await page.locator("#count").getByText(/^Sent/).waitFor(); const got = await wait(s, 8); assert.match(got, /We lose orders/); assert.match(got, /Very little/); await page.done();
  } finally { qa("stop", s); }
});

test("attachments in a Claude artifact go to its storage, and a plain file says to hand them over", async () => {
  const s = session("assets", "app"), html = file(qa("build", s).trim());
  let page = await open(html, { init: () => {
    const subs = {}, docs = window.docs = {}, up = window.up = [], gone = window.gone = [], snapOf = (p) => ({ exists: !!docs[p], data: () => docs[p] });
    const db = { doc: (p) => ({ get: async () => snapOf(p), set: async (d) => { docs[p] = structuredClone(d); }, onSnapshot: (f) => { subs[p] = f; f(snapOf(p)); } }) };
    window.agent = (p, d) => { docs[p] = d; subs[p]?.(snapOf(p)); };
    const assets = { upload: async (b) => { if (/zip/.test(b.type)) throw Object.assign(new Error("This kind of file is not supported."), { code: "unsupported_type" }); up.push(b.name); return { id: `as${up.length}`, url: "" }; }, delete: async (i) => gone.push(i) };
    window.claude = { use: async (n) => ({ db, assets })[n] || null };
  } });
  let x = await to(page, "outcome"); await paste(page, "body", [["image.png", "image/png", PNG], ["a.zip", "application/zip", b64("PK")]]);
  await x.getByText("a.zip was not accepted. This kind of file is not supported.").waitFor(); await x.getByRole("button", { name: "Dismiss" }).click(); await x.getByText("Pasted image 1.png").waitFor();
  await page.getByRole("button", { name: "Send answers" }).click(); await eventually(async () => assert.equal(await page.evaluate('docs["answers/main"].files[0].asset'), "as1"));
  const a = join(dirname(s), "a.json"); writeFileSync(a, JSON.stringify(await page.evaluate('docs["answers/main"]'))); assert.match(qa("read", s, "--answers", a), /Pasted-image-1\.png.*: asset `as1`/);
  const out = join(dirname(s), "out"), miss = qa("spec", s, "--answers", a, "-o", out).match(/read asset as1, save it as (.+?), then/)[1]; mkdirSync(dirname(miss)); writeFileSync(miss, Buffer.from(PNG, "base64")); qa("spec", s, "--answers", a, "-o", out); assert.ok(existsSync(join(out, "attachments/Pasted-image-1.png")));
  qa("unlock", s); await page.evaluate((d) => window.agent("session/main", d), JSON.parse(qa("inline", s))); await page.getByText("Sent. Waiting").waitFor({ state: "detached" }); await to(page, "outcome");
  await x.getByRole("button", { name: "Remove Pasted image 1.png" }).click(); await eventually(async () => assert.deepEqual(await page.evaluate("gone"), ["as1"])); await page.done();

  page = await open(html); x = await to(page, "outcome"); await paste(page, "body", [["image.png", "image/png", PNG]]); await x.getByText("Add it to the chat yourself.").waitFor(); await x.getByRole("button", { name: "Copy image" }).waitFor();
  await page.reload(); await (await to(page, "outcome")).getByText("Pasted image 1.png").waitFor(); await page.done();
});

test("a Claude artifact: answers go to its database, questions arrive from it, clarifications are instant", async () => {
  const s = session("claude", "form"), page = await open(file(qa("build", s).trim()), { init: () => {
    const docs = {}, subs = {}, freeze = (x) => { if (x && typeof x === "object") { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
    const snapOf = (p) => ({ exists: !!docs[p], data: () => docs[p] });
    window.docs = docs; window.agent = (p, d) => { docs[p] = freeze(d); (subs[p] || []).forEach((f) => f(snapOf(p))); };
    docs["answers/main"] = freeze({ v: 1, session: "team-offsite", rev: 3, tone: "plain", answers: { people: { value: 40 } }, notes: [], asks: [], sent: null });
    const sample = async () => {}; sample.json = async () => ({ plain: "Yes, everything.", verbose: "Gross." });
    const db = { doc: (p) => ({ get: async () => snapOf(p), set: async (d) => window.agent(p, structuredClone(d)), onSnapshot: (f) => { (subs[p] ||= []).push(f); f(snapOf(p)); } }) };
    window.claude = { use: async (n) => ({ db, sample })[n] || null };
  } });
  await to(page, "people"); await eventually(async () => assert.equal(await page.locator("#q-people input").inputValue(), "40"));
  await (await to(page, "people")).locator("input").fill("41");
  await page.getByRole("button", { name: "Send answers" }).click();
  await eventually(async () => assert.equal(await page.evaluate('docs["answers/main"].answers.people.value'), 41));
  const sent = await page.evaluate('docs["answers/main"].sent.rev'); assert.ok(sent); await page.getByText("Sent. Waiting for the assistant.").waitFor(); assert.equal(await page.locator("#form").evaluate((e) => e.inert), true);
  // The agent keeps what it read, so add knows which sending it hands back; the page applies its changes.
  const copy = join(dirname(s), "copy.json"); writeFileSync(copy, JSON.stringify(await page.evaluate('docs["answers/main"]'))); qa("read", s, "--answers", copy); add(s, { clear: "people" }); const back = JSON.parse(qa("inline", s)); assert.equal(back.opened, sent);
  await page.evaluate((d) => window.agent("session/main", d), back); await page.getByText("Sent. Waiting").waitFor({ state: "detached" }); await (await to(page, "people")).getByText("The assistant cleared your answer “41 people”.").waitFor(); await eventually(async () => assert.equal(await page.evaluate('docs["answers/main"].answers.people.value'), undefined));
  { const b = await to(page, "budget"); await b.getByPlaceholder("What is unclear?").fill("Tax?"); await b.getByRole("button", { name: "Ask", exact: true }).click(); }
  await page.locator("#q-budget").getByText("Yes, everything.").waitFor();
  const more = structuredClone(back); more.questions.push({ id: "town", type: "short", title: "Which town?" });
  await page.evaluate((d) => window.agent("session/main", d), more); await to(page, "town"); await page.done();
});

test("mockups: compare, comment on a part, a screen and all of them, choose; nothing of theirs runs", async () => {
  const s = session("mock", "app"), d = JSON.parse(readFileSync(s, "utf8"));
  writeFileSync(join(dirname(s), "mockups/work-queue.html"), `${readFileSync(join(dirname(s), "mockups/work-queue.html"), "utf8")}<script>parent.postMessage("ran","*")</script>`);
  writeFileSync(s, JSON.stringify(d));
  const page = await open(file(qa("build", s).trim()), { init: () => { addEventListener("message", (e) => { if (e.data === "ran") window.ran = true; }); } });
  const q = await to(page, "home"); assert.equal(await q.locator("iframe").count(), 3);
  await q.locator("iframe").nth(1).contentFrame().getByText("Stopped by the operator").waitFor();
  assert.equal(await page.evaluate("!!window.ran"), false);
  await q.getByRole("button", { name: "Open Work queue" }).click();
  const z = page.locator("#zoom"), inside = () => z.locator("iframe").contentFrame(), write = async (t) => { await z.locator(".pop textarea").fill(t); await z.getByRole("button", { name: "Save" }).click(); };
  await inside().getByText("Order a part").click(); await write("Only the planner orders");
  assert.equal(await page.evaluate("!!window.ran"), false);
  await inside().getByText("1.8 bar").click(); await z.getByRole("button", { name: "Select more around it" }).click(); await z.locator(".pop b").getByText("1.8 bar, normal is 3.0").waitFor(); await write("Show a trend");
  await z.locator(".pin").nth(1).waitFor(); await snap(page, "review");
  // Clicking elsewhere keeps what was typed; a comment can be edited and removed.
  await inside().getByText("Mine 1").click(); await z.locator(".pop textarea").fill("Not needed"); await inside().getByText("Ravi, 09:14").click(); await z.locator(".pop b").getByText("Ravi, 09:14").waitFor(); if (shots) await page.screenshot({ path: join(shots, "comment.png") }); await z.getByRole("button", { name: "Cancel" }).click();
  await z.locator(".pins button").nth(2).click(); await z.getByRole("button", { name: "Remove" }).click(); assert.equal(await z.locator(".pins li").count(), 2);
  // By keyboard, too.
  await inside().locator("body").focus(); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await z.locator(".pop b").getByText("MACHHUB").waitFor(); await page.keyboard.press("Escape"); assert.equal(await z.locator(".pop").count(), 0); assert.ok(await z.isVisible());
  await z.getByLabel("Comment on Work queue").fill("Too dense"); await z.getByLabel("Comment on all of them").fill("Status colours from the first");
  await z.getByRole("button", { name: "Done" }).click();
  const record = () => page.evaluate(() => QA.markdown(JSON.parse(document.getElementById("qa-data").textContent).session, JSON.parse(localStorage.getItem("qa:maintenance-requests"))));
  // Comments count before anything is chosen.
  let o = await record(); for (const t of ["**All of them**: Status colours from the first", "**Work queue**, whole screen: Too dense", '**Work queue**, the part "Order a part": Only the planner orders (desktop size, `div:nth-child', "Show a trend"]) assert.ok(o.includes(t), `${t}\n${o}`);
  await (await spec(page, "decisions/03-screens.md")).getByText("Only the planner orders").waitFor(); await to(page, "home");
  await q.getByRole("button", { name: "2 parts commented" }).click(); await z.getByRole("button", { name: "Shift timeline" }).click(); await z.getByRole("button", { name: "Choose this" }).click(); await z.getByRole("button", { name: "Done" }).click();
  await q.getByRole("button", { name: "Chosen" }).waitFor(); await snap(page, "app");
  await (await spec(page, "screens/shift-timeline.html")).locator("iframe").contentFrame().getByText("Morning shift, Tuesday").waitFor(); if (shots) await page.screenshot({ path: join(shots, "spec-screen.png") }); await to(page, "home");
  await q.getByRole("button", { name: "Phone" }).click(); assert.equal(await q.locator("iframe").first().evaluate((e) => e.style.width), "390px");
  // The sandbox logs the blocked script; that is the point of the test.
  await page.context().close();
});

test("figures: a flow and a drawing on a question, an option and a reply", async () => {
  const s = session("figures", "form"), d = JSON.parse(readFileSync(s, "utf8")), draw = '<svg viewBox="0 0 200 60"><script>top.ran=1</script><rect x="1" y="1" width="90" height="58" fill="var(--surface)" stroke="var(--accent)"/><text x="12" y="35">Hall</text></svg>';
  writeFileSync(join(dirname(s), "hall.svg"), `<?xml version="1.0"?>\n${draw}`);
  d.questions[0].figure = { flow: ["Format", { plain: "Place", verbose: "Venue shortlist" }, "Booking"], here: 0 };
  d.questions[0].options[0].figure = { file: "hall.svg", alt: "A hall with one door" };
  d.replies = [{ to: "k1", plain: "a", verbose: "b", figure: { svg: draw, alt: "The same hall" } }];
  writeFileSync(s, JSON.stringify(d));
  const a = join(dirname(s), "a.json"); writeFileSync(a, JSON.stringify({ v: 1, session: d.id, rev: 1, tone: "verbose", answers: {}, notes: [], asks: [{ id: "k1", q: "budget", text: "?" }] }));
  for (const width of [1280, 360]) {
    const page = await open(file(qa("build", s, "--answers", a).trim()), { width });
    await page.locator("#q-format .flow li.here").getByText("Format").waitFor(); await page.getByText("Venue shortlist").waitFor();
    for (const [id, alt] of [["format", "A hall with one door"], ["budget", "The same hall"]]) await eventually(async () => { await to(page, id); assert.ok(await page.getByAltText(alt).evaluate((e) => e.naturalWidth > 0)); });
    await to(page, "format");
    assert.equal(await page.evaluate("!!window.ran"), false); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (shots) await page.locator("#q-format").screenshot({ path: join(shots, `figure-${width}.png`) });
    await page.done();
  }
});

test("a mockup that cannot answer still takes comments, by position", async () => {
  const s = session("mute", "app"), page = await open(file(qa("build", s).trim()), { width: 390, height: 800, init: () => { if (self !== top) addEventListener("message", (e) => e.stopImmediatePropagation(), true); else addEventListener("message", (e) => e.stopImmediatePropagation(), true); } });
  await (await to(page, "home")).getByRole("button", { name: "Open Plant at a glance" }).click(); const z = page.locator("#zoom");
  await z.locator(".cover").waitFor(); await z.locator(".cover").click({ position: { x: 60, y: 80 } }); await z.locator(".pop textarea").fill("Too big"); await z.getByRole("button", { name: "Save" }).click(); await z.locator(".pin").waitFor();
  if (shots) await page.screenshot({ path: join(shots, "review-phone.png") });
  await z.getByText(/Spot \d+% across/).waitFor(); await page.context().close();
});

test("date and time: pick or type, by mouse and keyboard, within limits", async () => {
  const s = session("dates", "form"), d = JSON.parse(readFileSync(s, "utf8")), get = (id) => d.questions.find((q) => q.id === id);
  Object.assign(get("day"), { min: "2027-03-02", max: "2027-04-20" }); Object.assign(get("start"), { min: "08:30", max: "17:00" }); for (const k of ["day", "start", "deadline"]) { delete get(k).showIf; } Object.assign(get("deadline"), { min: null, max: null }); writeFileSync(s, JSON.stringify(d));
  for (const [width, colorScheme] of [[1280, "light"], [360, "dark"]]) {
    const page = await open(file(qa("build", s, "-o", join(dir, `dates-${width}.html`)).trim()), { width, colorScheme, locale: "en-GB" }), value = (id) => page.evaluate((k) => JSON.parse(localStorage.getItem("qa:team-offsite")).answers[k].value, id);
    let x;
    assert.equal(await page.locator("input[type=date],input[type=time],input[type=datetime-local]").count(), 0);
    x = await to(page, "day"); await x.getByRole("button", { name: "Open the calendar" }).click(); assert.ok(await x.getByRole("button", { name: "Mon 1 Mar 2027" }).isDisabled()); if (shots) await x.screenshot({ path: join(shots, `date-${width}.png`) });
    await x.getByRole("button", { name: "Thu 4 Mar 2027" }).click(); assert.equal(await value("day"), "2027-03-04"); assert.equal(await x.locator(".field").getByRole("textbox").inputValue(), "Thu 4 Mar 2027");
    await page.keyboard.press("Enter"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("PageDown"); await page.keyboard.press("Enter"); assert.equal(await value("day"), "2027-04-11");
    x = await to(page, "start"); await x.getByRole("button", { name: "Open the clock" }).click(); assert.ok(await x.getByRole("button", { name: "07" }).isDisabled());
    await x.getByRole("group", { name: "Hour" }).getByRole("button", { name: "08" }).click(); assert.equal(await value("start"), "08:30"); await x.getByRole("group", { name: "Minute" }).getByRole("button", { name: "45" }).click(); assert.equal(await value("start"), "08:45"); await x.getByRole("button", { name: "Done" }).click();
    const t = (await to(page, "deadline")).locator(".field"); await t.getByRole("textbox").fill("20/1/2027 5pm"); await page.keyboard.press("Enter"); assert.equal(await value("deadline"), "2027-01-20T17:00");
    await t.getByRole("button", { name: "Open the calendar" }).click(); await t.getByRole("button", { name: "Clear" }).click(); await t.getByRole("button", { name: /^\w+ 15 / }).click(); await t.getByText("Now pick a time.").waitFor(); await t.getByRole("group", { name: "Hour" }).getByRole("button", { name: "14" }).click();
    assert.match(await value("deadline"), /-15T14:00$/); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (shots) await t.screenshot({ path: join(shots, `datetime-${width}.png`) }); await page.keyboard.press("Escape");
    await t.getByRole("textbox").fill("31 Feb 2027 9:00"); await page.keyboard.press("Enter"); await t.getByText(/Not clear yet/).waitFor(); assert.equal(await value("deadline"), ""); await page.done();
  }
});

test("every question reads differently at each level, and a level without texts is not offered", async () => {
  for (const name of Object.keys(samples)) {
    const s = session(`tone-${name}`, name), d = JSON.parse(readFileSync(s)); assert.doesNotMatch(qa("check", s), /clarify|balanced/);
    for (const q of d.questions) assert.equal(new Set(["plain", "balanced", "verbose"].map((t) => q.clarify[t])).size, 3, q.id);
  }
  const s = session("tone", "app"), d = JSON.parse(readFileSync(s)), c = d.questions[0].clarify, why = (p) => p.locator(`#q-${d.questions[0].id} .why`).innerText();
  let page = await open(file(qa("build", s).trim())); const tone = (n) => page.locator("#tone").getByRole("button", { name: n });
  for (const t of ["Balanced", "Verbose", "Plain"]) { await tone(t).click(); assert.equal(await why(page), c[t.toLowerCase()]); }
  await page.locator(`#q-${d.questions[0].id}`).getByRole("button", { name: "More detail" }).click(); assert.equal(await why(page), c.balanced); await page.done();
  for (const q of d.questions) delete q.clarify.balanced; writeFileSync(s, JSON.stringify(d));
  page = await open(file(qa("build", s).trim())); assert.equal(await tone("Balanced").count(), 0); assert.equal(await tone("Plain").getAttribute("aria-pressed"), "true");
  await page.locator(`#q-${d.questions[0].id}`).getByRole("button", { name: "More detail" }).click(); assert.equal(await why(page), c.verbose); await page.done();
});

test("the last question leads to the spec, and the same button leads back", async () => {
  const s = session("end", "ideas"), page = await open(file(qa("build", s).trim())), next = page.locator("#next");
  await to(page, "ideas"); assert.equal(await next.innerText(), "See the spec"); await next.click();
  await page.locator("#file").getByText("0 of 4 decided.").waitFor(); assert.equal(await next.innerText(), "Back to questions"); assert.equal(await page.locator("#back").isVisible(), false);
  await next.click(); assert.ok(await page.locator("#q-ideas").isVisible()); assert.equal(await next.innerText(), "See the spec"); await page.done();
});

// Reads a zip by its index, and unpacks it with the system's own tool where there is one.
const unzip = (b) => { const end = b.lastIndexOf(Buffer.from("PK\x05\x06", "latin1")), out = {}; let p = b.readUInt32LE(end + 16); for (let i = 0; i < b.readUInt16LE(end + 10); i++) { const n = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), size = b.readUInt32LE(p + 24), from = at + 30 + b.readUInt16LE(at + 26); out[b.toString("utf8", p + 46, p + 46 + n)] = b.subarray(from, from + size); assert.equal(crc32(out[b.toString("utf8", p + 46, p + 46 + n)]), b.readUInt32LE(p + 16)); p += 46 + n; } return out; };
test("the spec as a zip, from the page and from the command line, with what was attached", async () => {
  const s = session("zip", "form", (d) => { d.title = "Café, 会议"; }), page = await open(qa("start", s, "--port", "0").trim());
  try {
    const x = await to(page, "avoid"); await x.getByRole("textbox").first().fill("Décide 年"); await paste(page, "body", [["image.png", "image/png", PNG]]); await x.getByText("Pasted image 1.png").waitFor();
    await eventually(() => assert.match(qa("read", s), /Décide 年[\s\S]*Pasted-image-1/)); await page.getByRole("button", { name: "Send answers" }).click(); await page.getByText("Sent. Waiting").waitFor();
    // Still there while the page waits: reading is not changing.
    await page.reload(); await spec(page); const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as zip" }).click()]), id = JSON.parse(readFileSync(s, "utf8")).id;
    assert.equal(d.suggestedFilename(), `${id}-spec.zip`); const a = unzip(readFileSync(await d.path())), z = join(dirname(s), "deep/spec.zip"); assert.match(qa("spec", s, "-o", z), /spec\.zip: \d+ files/); const b = unzip(readFileSync(z)), dir = join(dirname(s), "out"); qa("spec", s, "-o", dir);
    assert.deepEqual(Object.keys(a), Object.keys(b)); assert.deepEqual(a[`${id}/attachments/Pasted-image-1.png`], Buffer.from(PNG, "base64"));
    for (const p in b) { assert.deepEqual(a[p], b[p]); assert.deepEqual(b[p], readFileSync(join(dir, p.slice(id.length + 1)))); }
    assert.match(b[`${id}/README.md`].toString(), /^# Café, 会议/); const to2 = join(dirname(s), "un"); mkdirSync(to2);
    try { execFileSync("tar", ["-xf", "deep/spec.zip", "-C", "un"], { cwd: dirname(s), stdio: "ignore" }); } catch { try { execFileSync("unzip", ["-q", "deep/spec.zip", "-d", "un"], { cwd: dirname(s), stdio: "ignore" }); } catch { return; } }
    assert.match(readFileSync(join(to2, id, "README.md"), "utf8"), /^# Café, 会议/);
  } finally { qa("stop", s); await page.done(); }
});

test("Copy all files puts the zip on the clipboard of this computer, and downloads it where that fails", async () => {
  const s = session("clip", "form"), at = dirname(s), fake = join(at, "clip.mjs"), said = join(at, "said.txt"), had = process.env.QA_CLIPBOARD;
  writeFileSync(fake, `import { writeFileSync, existsSync } from "node:fs"; if (existsSync(${JSON.stringify(join(at, "broken"))})) process.exit(1); writeFileSync(${JSON.stringify(said)}, process.argv[2]);`); process.env.QA_CLIPBOARD = fake;
  let page; try {
    page = await open(qa("start", s, "--port", "0").trim()); await (await to(page, "avoid")).getByRole("textbox").first().fill("Long talks"); await spec(page);
    // Pressed at once: what was just typed is in it.
    await page.getByRole("button", { name: "Copy all files" }).click(); await page.getByText(/-spec\.zip copied\. Paste it/).waitFor();
    const z = readFileSync(said, "utf8"), all = unzip(readFileSync(z)); assert.match(z, /-spec\.zip$/); assert.ok(Object.values(all).some((b) => b.toString().includes("Long talks")));
    writeFileSync(join(at, "broken"), ""); const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Copy all files" }).click()]); assert.match(d.suggestedFilename(), /-spec\.zip$/); await page.getByText("downloaded instead").waitFor();
    // A 501 is part of this: the browser reports it as an error by itself.
  } finally { if (had === undefined) delete process.env.QA_CLIPBOARD; else process.env.QA_CLIPBOARD = had; qa("stop", s); await page?.context().close(); }
});

test("on a remote machine the zip is downloaded, never put on that machine's clipboard", async () => {
  const s = session("away", "form"), at = dirname(s), fake = join(at, "clip.mjs"), said = join(at, "said.txt"), had = { ...process.env };
  writeFileSync(fake, `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(said)}, "");`); Object.assign(process.env, { QA_CLIPBOARD: fake, SSH_CONNECTION: "10.0.0.2 50000 10.0.0.1 22" });
  let page; try {
    const url = qa("start", s, "--port", "0").trim(); page = await open(url); await spec(page); assert.equal(await page.getByRole("button", { name: "Copy all files" }).count(), 0); await page.getByRole("button", { name: "Copy all text" }).waitFor();
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as zip" }).click()]); assert.match(d.suggestedFilename(), /-spec\.zip$/);
    assert.equal((await fetch(url.replace("/?", "/api/copy?"), { method: "POST" })).status, 403); assert.equal(existsSync(said), false); await page.done();
  } finally { for (const k of ["QA_CLIPBOARD", "SSH_CONNECTION"]) if (had[k] === undefined) delete process.env[k]; else process.env[k] = had[k]; qa("stop", s); }
});

test("a Claude artifact saves the zip through its own download, and has no button without it", async () => {
  const s = session("zip-claude", "ideas"), html = file(qa("build", s).trim());
  const page = await open(html, { init: () => { window.claude = { use: async (n) => (n === "downloads" ? { save: async ({ filename, data }) => { window.got = [filename, data.size]; } } : null) }; } });
  await spec(page); await page.getByRole("button", { name: "Download as zip" }).click(); await page.getByText("is on its way").waitFor(); assert.match((await page.evaluate("got"))[0], /-spec\.zip$/); await page.done();
  const none = await open(html, { init: () => { window.claude = { use: async () => null }; } }); await spec(none); await none.getByRole("button", { name: "Copy all text" }).waitFor(); assert.equal(await none.getByRole("button", { name: "Copy all files" }).count(), 0); assert.equal(await none.getByRole("button", { name: "Download as zip" }).count(), 0); await none.done();
  const no = await open(html, { init: () => { window.claude = { use: async (n) => (n === "downloads" ? { save: async () => { throw Object.assign(new Error("No"), { code: "declined" }); } } : null) }; } });
  await spec(no); await no.getByRole("button", { name: "Download as zip" }).click(); await no.getByText("The zip was not saved.").waitFor(); await no.done();
});

test("the list of open points goes when nothing is open, and a file of the user's own stays", () => {
  const s = session("closed", "form", (d) => { d.questions = [{ ...d.questions.find((q) => q.type === "short" || q.type === "long"), id: "only", showIf: undefined, dependsOn: undefined, from: undefined }]; }), out = join(dirname(s), "out"), f = join(out, "open-points.md");
  qa("spec", s, "-o", out); assert.ok(existsSync(f)); const st = { v: 1, rev: 1, answers: { only: { value: "Yes", at: "2026-01-01T00:00:00.000Z" } }, notes: [], asks: [], files: [] }; writeFileSync(join(dirname(s), "session.answers.json"), JSON.stringify(st));
  assert.match(qa("spec", s, "-o", out), /removed: nothing is open/); assert.equal(existsSync(f), false); writeFileSync(f, "Mine"); qa("spec", s, "-o", out); assert.equal(readFileSync(f, "utf8"), "Mine");
});

test("theme: the button wins over an app that sets its own theme on the page, as Claude artifacts do", async () => {
  const s = session("host", "app"), page = await open(file(qa("build", s).trim())), bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor), app = (t) => page.evaluate((x) => { document.documentElement.dataset.theme = x; document.documentElement.style.colorScheme = x; }, t);
  await app("dark"); await page.getByRole("button", { name: "Switch to light theme" }).click(); assert.equal(await bg(), "rgb(255, 255, 255)");
  await app("dark"); await eventually(async () => assert.equal(await bg(), "rgb(255, 255, 255)"));
  await page.reload(); await app("dark"); await eventually(async () => assert.equal(await bg(), "rgb(255, 255, 255)"));
  await page.getByRole("button", { name: "Switch to dark theme" }).click(); assert.equal(await bg(), "rgb(2, 2, 3)"); await page.done();
});

test("theme: starts on the device's setting, the button switches page and mockups, and it is remembered", async () => {
  const s = session("theme", "app"), page = await open(file(qa("build", s).trim()), { colorScheme: "dark" }), bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(await bg(), "rgb(2, 2, 3)"); await to(page, "home"); if (shots) await page.screenshot({ path: join(shots, "home-dark.png") });
  await page.getByRole("button", { name: "Switch to light theme" }).click(); assert.equal(await bg(), "rgb(255, 255, 255)");
  assert.equal(await page.locator("#q-home iframe").first().contentFrame().locator("html").getAttribute("data-theme"), "light"); if (shots) await page.screenshot({ path: join(shots, "home-light.png") });
  await page.reload(); assert.equal(await bg(), "rgb(255, 255, 255)"); await page.getByRole("button", { name: "Switch to dark theme" }).waitFor(); assert.equal(await page.locator("header,footer").getByText("MACHHUB", { exact: true }).count(), 0); await page.done();
});

test("fits a phone and a narrow side panel, in light and dark", async () => {
  const s = session("narrow", "form"), url = file(qa("build", s).trim());
  for (const [width, colorScheme] of [[360, "dark"], [720, "light"]]) {
    const page = await open(url, { width, height: 780, colorScheme });
    await (await to(page, "format")).getByLabel("Training").check(); await (await to(page, "people")).locator("input").fill("9"); await (await to(page, "format")).getByLabel("Getting to know").check();
    for (const tab of ["Questions", "Map", "Spec"]) { await page.locator("#tabs").getByRole("button", { name: tab }).click(); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab} at ${width}`); await snap(page, `${width}-${tab}`); }
    await page.locator("#tabs").getByRole("button", { name: "Map" }).click(); await page.locator("#map button").first().click(); assert.equal(await page.locator("#q-format").isVisible(), true); await page.done();
  }
});

test("think first: gaps, one challenge, a verdict, then the brief", async () => {
  const s = session("think", "think"), page = await open(qa("start", s, "--port", "0").trim()), c = { plain: "What it changes.", balanced: "What it changes, and the price of it.", verbose: "w ".repeat(90) };
  const add = (x) => { const p = join(dirname(s), "add.json"); writeFileSync(p, JSON.stringify(x)); qa("add", s, p); };
  try {
    await (await to(page, "wrong")).getByLabel("Goods stand in the aisles").check(); await (await to(page, "nothing")).getByLabel("We lose orders").check(); await (await to(page, "oldstock")).getByLabel("Nobody has checked").check(); await snap(page, "think-1");
    await page.locator("#send").click(); const got = await wait(s, 8); assert.match(got, /Nobody has checked/); assert.match(got, /We lose orders/);
    add({ groups: [{ id: "verdict", title: "Verdict" }], questions: [
      { id: "challenge", group: "sure", type: "single", topic: "Clear out first", title: "Nobody has checked the old stock. Could clearing it be enough?", clarify: c, options: [{ id: "maybe", label: "It could be" }, { id: "no", label: "No, and I know why" }] },
      { id: "verdict", group: "verdict", type: "single", topic: "Verdict", title: "So, what do we do?", clarify: c, dependsOn: ["challenge", "oldstock"], options: [{ id: "go", label: "Go ahead" }, { id: "find", label: "Find out first", hint: "List the stock by last movement", recommended: true }] }] });
    await (await to(page, "challenge")).getByLabel("It could be").check(); await (await to(page, "verdict")).getByLabel("Find out first").check(); await snap(page, "think-2"); await page.locator("#send").click(); assert.match(await wait(s, 8), /Find out first/);
    add({ files: [{ path: "spec/brief.md", text: "**Goal:** Goods never stand in the aisles.\n\n**Verdict:** Find out first." }] }); await (await spec(page, "spec/brief.md")).getByText("Goods never stand in the aisles.").waitFor();
    // A fact that turns up later puts the verdict in question.
    await (await to(page, "oldstock")).getByLabel("Very little").check(); await page.locator("#send").click(); assert.match(await wait(s, 8), /Check again[\s\S]*what do we do\?/); await page.done();
  } finally { qa("stop", s); }
});

test("check stops the mistakes an agent makes", () => {
  const at = join(dir, "bad.json"), bad = (s) => { writeFileSync(at, JSON.stringify({ v: 1, id: "x", title: "X", ...s })); return fails("check", at); }, c = { plain: "a", verbose: "b" };
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", clarify: { plain: "w".repeat(300), verbose: "b" } }] }), /clarify.plain is 300 characters/);
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", clarify: c, showIf: { q: "zz" } }] }), /does not exist/);
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", showIf: { q: "b" } }, { id: "b", type: "short", title: "B", showIf: { q: "a" } }] }), /circle/);
  assert.match(bad({ questions: [], files: [{ path: "../x.md", text: "x" }] }), /relative path/);
  assert.match(bad({ kind: "app", questions: [{ id: "ui", type: "mockup", title: "UI", options: [{ id: "a", label: "A", html: "x" }, { id: "b", label: "B", html: "x" }] }] }), /at least three mockups/);
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", clarify: c, figure: { svg: "<svg/>" } }] }), /needs alt/);
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", clarify: c, figure: { src: "https://example.com/a.png", alt: "x" } }] }), /needs flow, svg, or a file/);
  for (const s of Object.values(samples)) qa("check", join(root, "skills", s));
});

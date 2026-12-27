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
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "skills/interactive-qa/scripts/qa.mjs");
const samples = { form: "interactive-qa/templates/session.example.json", ideas: "brainstorm-board/templates/brainstorm.json", app: "app-brainstorm/templates/app-brainstorm.json" };
const { chromium } = createRequire(join(root, "tests/app/package.json"))(process.env.PW_MODULE ?? "@playwright/test");
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });

const qa = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
// Without blocking this process: Playwright answers the page's requests from it.
const wait = async (s, seconds) => (await promisify(execFile)(process.execPath, [cli, "wait", s, "--timeout", String(seconds)])).stdout;
const fails = (...args) => { try { qa(...args); } catch (e) { return e.stderr; } assert.fail("expected an error"); };
let dir, browser;
before(async () => { dir = mkdtempSync(join(tmpdir(), "qa-")); browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}); });
after(async () => { await browser.close(); rmSync(dir, { recursive: true, force: true }); });

function session(name, sample) {
  const at = join(dir, name); mkdirSync(at);
  cpSync(dirname(join(root, "skills", samples[sample])), at, { recursive: true });
  const file = join(at, "session.json"); cpSync(join(root, "skills", samples[sample]), file); return file;
}
async function open(url, { width = 1280, height = 900, init, ...more } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...more }), page = await ctx.newPage(), errors = [];
  // The page must read well without its web fonts, and tests must not need the network.
  if (!shots) await ctx.route(/^https:/, (r) => r.fulfill({ contentType: "text/css", body: "" }));
  page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (init) await page.addInitScript(init);
  await page.goto(url); page.done = async () => { assert.deepEqual(errors, []); await ctx.close(); }; return page;
}
const file = (p) => pathToFileURL(p).href;
const snap = async (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });
const eventually = async (f) => { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 100)); } };

test("every question type, branching, change of mind and notes, over the local server", async () => {
  const s = session("server", "form"), url = qa("start", s, "--port", "0").trim(), page = await open(url);
  try {
    const q = (id) => page.locator(`#q-${id}`);
    assert.equal(await q("trainer").isVisible(), false);
    await q("format").getByLabel("Training").check();
    await q("trainer").getByRole("textbox").fill("A facilitator");
    await q("needs").getByLabel("Breakout rooms").check();
    await q("needs").getByLabel("Something else").check();
    await q("needs").getByLabel(/Your own answer/).fill("Good coffee");
    await q("people").getByRole("spinbutton").fill("1");
    await q("people").getByText("Must be 2 or more.").waitFor();
    await q("people").getByRole("spinbutton").fill("24");
    await q("budget").getByRole("spinbutton").fill("30000");
    await q("day").locator("input").fill("2027-03-04");
    await q("start").locator("input").fill("09:30");
    await q("deadline").locator("input").fill("2027-01-20T17:00");
    await q("avoid").getByRole("textbox").fill("Too many slides\nNo breaks");
    await page.locator("#map").getByText("Training", { exact: true }).waitFor();

    // Change of mind: the old answer is kept, the branch closes, dependants are flagged.
    await q("format").getByLabel("Planning the year").check();
    await q("format").getByText("Changed from “Training”.").waitFor();
    await q("format").getByLabel(/Why you changed/).fill("The board asked for it");
    assert.equal(await q("trainer").isVisible(), false);
    await q("budget").getByText("Is this still right?").waitFor();
    assert.equal(await page.locator("#map li.was").innerText(), "Training");
    await q("budget").getByRole("button", { name: "Still right" }).click();
    await q("day").getByRole("button", { name: "Not sure yet" }).click();
    await q("people").getByRole("button", { name: "Another idea" }).click();
    await q("people").getByPlaceholder(/alternative/).fill("Two smaller groups"); await q("people").getByRole("button", { name: "Save idea" }).click();
    await page.getByRole("button", { name: "Side note" }).click(); await page.locator("#nt").fill("Check school holidays"); await page.getByRole("button", { name: "Save note" }).click();
    await snap(page, "form");

    await page.getByRole("button", { name: "Send answers" }).click();
    const got = await wait(s, 8);
    for (const t of ["The user sent", "(`format`): Planning the year", "Training → Planning the year. Why: The board asked for it", "Breakout rooms, Good coffee", "24 people", "30000 MYR", "09:30", "2027-01-20 17:00", "Too many slides / No breaks", "leaning to 2027-03-04", "Two smaller groups (on: How many people?)", "Check school holidays", "Who should lead the training?: A facilitator"]) assert.ok(got.includes(t), `${t}\n---\n${got}`);
    assert.match(await wait(s, 0), /Nothing new/);

    // A question about a question comes back at once, and the reply shows up live.
    await q("budget").getByRole("button", { name: "Ask about this" }).click(); await q("budget").getByPlaceholder("What is unclear?").fill("Is tax included?"); await q("budget").getByRole("button", { name: "Ask", exact: true }).click();
    const asked = await wait(s, 8), id = asked.match(/- `(\w+)` on `budget`: Is tax/)[1];
    execFileSync(process.execPath, [cli, "add", s, "-"], { input: JSON.stringify({ replies: [{ to: id, plain: "Yes, put the full amount.", technical: "Yes: gross, including SST." }], questions: [{ id: "town", group: "details", type: "short", title: "Which town?", clarify: { plain: "Near is cheaper.", technical: "Drives transport cost." } }], summary: { text: "A planning offsite for 24." } }) });
    await q("budget").getByText("Yes, put the full amount.").waitFor(); await q("town").waitFor();
    await page.locator("#sum").getByText("A planning offsite for 24.").waitFor();
    await page.locator("#tone").getByRole("button", { name: "Technically" }).click();
    await q("budget").getByText("Yes: gross, including SST.").waitFor();
    await q("town").getByText("Drives transport cost.").waitFor();
    // Answers survive a reload.
    await page.reload(); assert.equal(await q("people").getByRole("spinbutton").inputValue(), "24");
    await page.done();
  } finally { qa("stop", s); }
  assert.equal(existsSync(s.replace(".json", ".server.json")), false);
});

test("a new question does not disturb the one being typed", async () => {
  const s = session("typing", "form"), page = await open(qa("start", s, "--port", "0").trim());
  try {
    const box = page.locator("#q-avoid textarea"); await box.click(); await page.keyboard.type("Half a sen");
    execFileSync(process.execPath, [cli, "add", s, "-"], { input: JSON.stringify({ questions: [{ id: "extra", group: "shape", type: "short", title: "Extra?", clarify: { plain: "a", technical: "b" } }] }) });
    await page.locator("#q-extra").waitFor(); await page.keyboard.type("tence");
    assert.equal(await box.inputValue(), "Half a sentence"); await page.done();
  } finally { qa("stop", s); }
});

test("going straight back to the first answer leaves no trace", async () => {
  const s = session("back", "form"), page = await open(file(qa("build", s).trim()));
  const f = page.locator("#q-format");
  await f.getByLabel("Training").check(); await page.locator("#q-people input").fill("9");
  await f.getByLabel("Planning the year").check(); await f.getByRole("button", { name: "Put it back" }).click();
  assert.equal(await f.getByLabel("Training").isChecked(), true); assert.equal(await f.getByText("Changed from").count(), 0); await page.done();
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
  const s = session("copy", "ideas"), page = await open(file(qa("build", s).trim()), { init: () => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.copied = t; } } }); } });
  await page.locator("#q-problem").getByLabel(/shelf is empty/).check();
  const idea = page.locator("#q-ideas");
  await idea.getByRole("group", { name: /Set a minimum/ }).getByRole("button", { name: "Keep" }).click();
  await idea.getByRole("group", { name: /supplier/ }).getByRole("button", { name: "Drop" }).click();
  await idea.getByPlaceholder("Add your own idea").fill("Label <b>shelves</b>"); await page.keyboard.press("Enter");
  assert.deepEqual(await page.locator("#map li.o.on").allInnerTexts(), ["The shelf is empty when we need a part", "Set a minimum for the 20 parts that stop a line", "Label <b>shelves</b>"]);
  await snap(page, "ideas");
  await page.getByRole("button", { name: "Copy for the chat" }).click();
  const text = join(dirname(s), "pasted.txt"); writeFileSync(text, `here you go\n${await page.evaluate("window.copied")}`);
  const got = qa("read", s, "--answers", text);
  assert.ok(got.includes("Keep: Set a minimum for the 20 parts that stop a line, Label <b>shelves</b>; Drop: Let the supplier"), got);
  await page.done();
  const again = await open(file(qa("build", s, "--answers", text, "-o", join(dir, "again.html")).trim()));
  await again.locator("#q-ideas").getByText("Label <b>shelves</b>").waitFor();
  assert.equal(await again.locator("#q-problem input").first().isChecked(), true); await again.done();
});

test("works where storage and the clipboard are blocked, as in a sandboxed preview", async () => {
  const s = session("blocked", "form"), built = readFileSync(qa("build", s).trim(), "utf8"), page = await open("about:blank");
  await page.evaluate((html) => { const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts"); f.style.cssText = "width:900px;height:800px"; f.srcdoc = html; document.body.append(f); }, built);
  const f = page.frameLocator("iframe"); await f.locator("#q-people input").fill("12");
  await f.getByRole("button", { name: "Copy for the chat" }).click();
  await f.getByLabel("Text to copy").waitFor(); assert.match(await f.getByLabel("Text to copy").inputValue(), /12 people/);
});

test("a Claude artifact: answers go to its database, questions arrive from it, clarifications are instant", async () => {
  const s = session("claude", "form"), page = await open(file(qa("build", s).trim()), { init: () => {
    const docs = {}, subs = {}, freeze = (x) => { if (x && typeof x === "object") { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
    const snapOf = (p) => ({ exists: !!docs[p], data: () => docs[p] });
    window.docs = docs; window.agent = (p, d) => { docs[p] = freeze(d); (subs[p] || []).forEach((f) => f(snapOf(p))); };
    docs["answers/main"] = freeze({ v: 1, session: "team-offsite", rev: 3, tone: "plain", answers: { people: { value: 40 } }, notes: [], asks: [], sent: null });
    const sample = async () => {}; sample.json = async () => ({ plain: "Yes, everything.", technical: "Gross." });
    const db = { doc: (p) => ({ get: async () => snapOf(p), set: async (d) => window.agent(p, structuredClone(d)), onSnapshot: (f) => { (subs[p] ||= []).push(f); f(snapOf(p)); } }) };
    window.claude = { use: async (n) => ({ db, sample })[n] || null };
  } });
  await page.locator("#q-people .unit").waitFor(); await eventually(async () => assert.equal(await page.locator("#q-people input").inputValue(), "40"));
  await page.locator("#q-people input").fill("41");
  await page.getByRole("button", { name: "Send answers" }).click();
  await eventually(async () => assert.equal(await page.evaluate('docs["answers/main"].answers.people.value'), 41));
  assert.ok(await page.evaluate('docs["answers/main"].sent.rev'));
  await page.locator("#q-budget").getByRole("button", { name: "Ask about this" }).click(); await page.getByPlaceholder("What is unclear?").fill("Tax?"); await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.locator("#q-budget").getByText("Yes, everything.").waitFor();
  const more = JSON.parse(readFileSync(s, "utf8")); more.questions.push({ id: "town", type: "short", title: "Which town?" });
  await page.evaluate((d) => window.agent("session/main", d), more); await page.locator("#q-town").waitFor(); await page.done();
});

test("mockups: compare, enlarge, choose, borrow; nothing inside them runs or loads", async () => {
  const s = session("mock", "app"), d = JSON.parse(readFileSync(s, "utf8"));
  writeFileSync(join(dirname(s), "mockups/work-queue.html"), `${readFileSync(join(dirname(s), "mockups/work-queue.html"), "utf8")}<script>parent.postMessage("ran","*")</script>`);
  writeFileSync(s, JSON.stringify(d));
  const page = await open(file(qa("build", s).trim()), { init: () => { addEventListener("message", (e) => { if (e.data === "ran") window.ran = true; }); } });
  const q = page.locator("#q-home"); assert.equal(await q.locator("iframe").count(), 3);
  await q.locator("iframe").nth(1).contentFrame().getByText("Stopped by the operator").waitFor();
  assert.equal(await page.evaluate("!!window.ran"), false);
  await q.getByRole("button", { name: "Enlarge Work queue" }).click(); await page.locator("#zoom").getByRole("button", { name: "Next" }).click();
  await page.locator("#zoom").getByText("Shift timeline (3 of 3)").waitFor(); await snap(page, "zoom");
  await page.locator("#zoom").getByRole("button", { name: "Choose this" }).click();
  await q.getByRole("button", { name: "Chosen" }).waitFor();
  await q.getByLabel("Take anything from the others?").fill("Status colours from the first");
  await q.getByLabel("Comment on Work queue").fill("Too dense"); await snap(page, "app");
  if (shots) await q.locator(".mocks").screenshot({ path: join(shots, "mocks.png") });
  await q.getByRole("button", { name: "Phone" }).click(); assert.equal(await q.locator("iframe").first().evaluate((e) => e.style.width), "390px");
  const o = await page.evaluate(() => QA.markdown(JSON.parse(document.getElementById("qa-data").textContent).session, JSON.parse(localStorage.getItem("qa:maintenance-requests"))));
  assert.ok(o.includes("Shift timeline. Take from the others: Status colours from the first. On Work queue: Too dense"), o);
  // The sandbox logs the blocked script; that is the point of the test.
  await page.context().close();
});

test("figures: a flow and a drawing on a question, an option and a reply", async () => {
  const s = session("figures", "form"), d = JSON.parse(readFileSync(s, "utf8")), draw = '<svg viewBox="0 0 200 60"><script>top.ran=1</script><rect x="1" y="1" width="90" height="58" fill="var(--surface)" stroke="var(--accent)"/><text x="12" y="35">Hall</text></svg>';
  writeFileSync(join(dirname(s), "hall.svg"), `<?xml version="1.0"?>\n${draw}`);
  d.questions[0].figure = { flow: ["Format", { plain: "Place", technical: "Venue shortlist" }, "Booking"], here: 0 };
  d.questions[0].options[0].figure = { file: "hall.svg", alt: "A hall with one door" };
  d.replies = [{ to: "k1", plain: "a", technical: "b", figure: { svg: draw, alt: "The same hall" } }];
  writeFileSync(s, JSON.stringify(d));
  const a = join(dirname(s), "a.json"); writeFileSync(a, JSON.stringify({ v: 1, session: d.id, rev: 1, tone: "technical", answers: {}, notes: [], asks: [{ id: "k1", q: "budget", text: "?" }] }));
  for (const width of [1280, 360]) {
    const page = await open(file(qa("build", s, "--answers", a).trim()), { width });
    await page.locator("#q-format .flow li.here").getByText("Format").waitFor(); await page.getByText("Venue shortlist").waitFor();
    for (const alt of ["A hall with one door", "The same hall"]) await eventually(async () => assert.ok(await page.getByAltText(alt).evaluate((e) => e.naturalWidth > 0)));
    assert.equal(await page.evaluate("!!window.ran"), false); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (shots) await page.locator("#q-format").screenshot({ path: join(shots, `figure-${width}.png`) });
    await page.done();
  }
});

test("fits a phone and a narrow side panel, in light and dark", async () => {
  const s = session("narrow", "form"), url = file(qa("build", s).trim());
  for (const [width, colorScheme] of [[360, "dark"], [720, "light"]]) {
    const page = await open(url, { width, height: 780, colorScheme });
    await page.locator("#q-format").getByLabel("Training").check(); await page.locator("#q-people input").fill("9"); await page.locator("#q-format").getByLabel("Getting to know").check();
    for (const tab of ["Questions", "Map", "Summary"]) { await page.locator("#tabs").getByRole("button", { name: tab }).click(); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab} at ${width}`); await snap(page, `${width}-${tab}`); }
    await page.locator("#tabs").getByRole("button", { name: "Map" }).click(); await page.locator("#map button").first().click(); assert.equal(await page.locator("#q-format").isVisible(), true); await page.done();
  }
});

test("check stops the mistakes an agent makes", () => {
  const at = join(dir, "bad.json"), bad = (s) => { writeFileSync(at, JSON.stringify({ v: 1, id: "x", title: "X", ...s })); return fails("check", at); }, c = { plain: "a", technical: "b" };
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", clarify: { plain: "w".repeat(300), technical: "b" } }] }), /clarify.plain is 300 characters/);
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", clarify: c, showIf: { q: "zz" } }] }), /does not exist/);
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", showIf: { q: "b" } }, { id: "b", type: "short", title: "B", showIf: { q: "a" } }] }), /circle/);
  assert.match(bad({ kind: "app", questions: [{ id: "ui", type: "mockup", title: "UI", options: [{ id: "a", label: "A", html: "x" }, { id: "b", label: "B", html: "x" }] }] }), /at least three mockups/);
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", clarify: c, figure: { svg: "<svg/>" } }] }), /needs alt/);
  assert.match(bad({ questions: [{ id: "a", type: "short", title: "A", clarify: c, figure: { src: "https://example.com/a.png", alt: "x" } }] }), /needs flow, svg, or a file/);
  for (const s of Object.values(samples)) qa("check", join(root, "skills", s));
});

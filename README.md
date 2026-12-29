# MACHHUB Extra skills (machhub-dev/skills-extra)

Optional [Agent Skills](https://agentskills.io) for building on MACHHUB, beyond the core set in [machhub-dev/plugins](https://github.com/machhub-dev/plugins). For the SCADA skills, install the core set first: they build on it. The Q&A skills work on their own.

## SCADA on the MACHHUB runtime

Four skills for building SCADA as a hosted MACHHUB app, from a basic operator screen to a live P&ID. They are the interim way to do this until MACHHUB Screens ships.

| Skill | For |
|---|---|
| [`scada-hmi-basics`](skills/scada-hmi-basics/SKILL.md) | ISA-101 screens: binding tags to symbols, alarms from MACHHUB's alarm engine, data quality, faceplates with confirmed writes, trends, a simulator and Playwright checks. Also read-only mimics as v2 HTML Artifacts. |
| [`scada-pid`](skills/scada-pid/SKILL.md) | P&ID drawings: equipment on one SVG sheet, process lines that snap to symbol ports, live flow, ISA-5.1 instruments. |
| [`scada-animation`](skills/scada-animation/SKILL.md) | Motion driven by plant state: rotors, flow, valve travel, levels, alarm blink; stopped on bad data and reduced motion. |
| [`scada-assets`](skills/scada-assets/SKILL.md) | The symbol contract; fetching and fitting the MIT-licensed FUXA and Equinor symbol sets; drawing custom symbols; licence rules. |

The skills ship templates (a framework-free HMI core in TypeScript, Svelte 5 components, test specs) and scripts. They ship no symbol artwork: apps fetch it from its public sources at pinned commits.

Needs `@machhub-dev/sdk-ts` with `sdk.alarms`, `sdk.tag.onConnectionChange` and value quality on `subscribe` (newer than 2.0.0-next.0). On an older SDK the screens still run, without alarms or quality.

## Interactive Q&A and brainstorming

Five skills that replace a wall of questions in chat with a page in the platform's built-in browser. They work in Claude, ChatGPT or Codex, and Gemini or Antigravity.

| Skill | For |
|---|---|
| [`interactive-qa`](skills/interactive-qa/SKILL.md) | The page and how to run it: forms (short and long text, single and multiple choice, number, date, time, datetime), one question at a time with a sidebar to ask, note or suggest, attachments by paste, drop or picker, changes of mind, explanations from plain to verbose, a diagram or picture where words fall short, a live decision map that branches from the user's own comments, a page that waits for the agent after each sending, and the final spec as a folder of Markdown files. |
| [`think-first`](skills/think-first/SKILL.md) | Before planning: the real problem, the assumptions behind the request, and what is still unknown. Ends with a one-page brief and a verdict: go ahead, change the goal, find out first, or stop. |
| [`decision-map`](skills/decision-map/SKILL.md) | Decisions that hang together: branches, paths not taken, what to check again after a change, and the record at the end. |
| [`brainstorm-board`](skills/brainstorm-board/SKILL.md) | Brainstorming on a sticky-note board, in clear steps: frame, list every idea, have the assistant rate, sort and group them, then decide. |
| [`app-brainstorm`](skills/app-brainstorm/SKILL.md) | Planning an app, on MACHHUB by default, with at least three UI mockups in MACHHUB's design system to compare, comment on part by part, and mix. |

The others need `interactive-qa` installed. Answers return to the agent live from a local page (needs Node 18+), through a Claude artifact's database, or by copy and paste from a single HTML file. Try it:

```bash
node skills/interactive-qa/scripts/qa.mjs start skills/app-brainstorm/templates/app-brainstorm.json --open
```

Add `--share` to fill in one board together with people on the same network. It prints a second link for them. Anyone with that link can read and change the answers, and the connection is not encrypted, so use it on a network you trust.

## Install

Any agent, with GitHub CLI 2.90+:

```bash
gh skill install machhub-dev/skills-extra --all --agent claude-code
```

Claude Code as a plugin:

```
/plugin marketplace add machhub-dev/skills-extra
/plugin install machhub-extra@machhub-extra
```

The other hosts (Codex, Cursor, Antigravity, ChatGPT) install it the same way as the core plugin; see the [plugins README](https://github.com/machhub-dev/plugins#-install) and use `machhub-dev/skills-extra` and `machhub-extra` in place of `machhub-dev/plugins` and `machhub`.

## Development

```bash
node scripts/validate.mjs
```

```bash
cd tests/app && npm ci && npx playwright install chromium && cd ../..
```

```bash
node scripts/test-templates.mjs --fetch
```

```bash
node scripts/test-qa.mjs
```

```bash
node scripts/test-clipboard.mjs --yes
```

`test-clipboard.mjs` copies the spec as a zip file and reads it back; it overwrites your clipboard. `validate.mjs` checks the skills' frontmatter, every relative link in their markdown, and the manifests. `test-templates.mjs` lays the templates out in `tests/app` as the skills tell an agent to, then typechecks them, builds the Artifact mimic, runs the skills' own Playwright specs on the simulator, and (with `--fetch`) fetches and fits real symbols. `test-qa.mjs` drives the Q&A page in a browser through each way it returns answers. CI runs all three on pull requests and on `master`; tags `v*` publish zips. Releasing works as in the core repo: bump `version` in the four versioned manifests, then tag.

To list the plugin in a public directory:

| Directory | Submit | What it takes |
|---|---|---|
| Claude | [claude.ai/directory/manage](https://claude.ai/directory/manage) | This repository, which must be public by then, and a paid plan |
| OpenAI (ChatGPT and Codex) | [platform.openai.com/plugins](https://platform.openai.com/plugins) | `machhub-extra-plugin.zip` from the release, as a verified business |
| Google Antigravity | [Partner intake form](https://antigravity.google/docs/build-plugins/#publish-to-the-antigravity-marketplace) | This repository, after `agy plugin validate .` |

## Licence

[MPL-2.0](LICENSE). Third-party assets an app fetches keep their own licences, recorded in that app's `THIRD_PARTY.md`.

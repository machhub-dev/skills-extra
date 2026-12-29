# Session format

For what `SKILL.md` does not cover. Read the section you need.

`session.json` is yours. The page writes the user's side to `session.answers.json` and never touches your file. `qa.mjs check` enforces what follows.

```json
{
  "v": 1,
  "id": "short-stable-id",
  "title": "What this session is about",
  "goal": "What will be settled at the end.",
  "tone": "plain",
  "kind": "decide",
  "groups": [{ "id": "basics", "title": "Basics", "about": "Optional line." }],
  "questions": [],
  "replies": [{ "to": "<ask id>", "plain": "…", "balanced": "…", "verbose": "…" }],
  "reviews": [],
  "files": [{ "path": "spec/requirements.md", "file": "draft/requirements.md" }],
  "summary": { "text": "The decision in a sentence or two." }
}
```

- `id`: answers belong to this id. Keep it for the whole session; a new id starts empty.
- `tone`: `plain`, `balanced` or `verbose`. Only the starting point; the user can move it.
- `kind`: `decide` (default), `brainstorm` or `app`. `app` requires at least three mockups in every mockup question.
- `groups` become the steps on the page, and one file each in `decisions/`.
- `files`: Markdown you write for the spec, as `text` or read from `file`. `path` is relative and ends in `.md`. A file with the same `path` as one the page makes replaces it.

## Questions

Every question has `id`, `type`, `title` and `clarify`. All should have a `topic` of up to 32 characters, which stands in for the title on the map and in the spec. All may have `group`, `optional`, `showIf`, `dependsOn` and `figure`.

| Type | The user sees | Extra fields | Value |
|---|---|---|---|
| `short` | One line of text | `placeholder`, `maxLength` | text |
| `long` | A text box | `placeholder` | text |
| `single` | Pick one | `options`, `other: false` to remove "Something else" | option id, or `{"other": "text"}` |
| `multi` | Pick several | `options`, `min`, `max`, `other` | list of the above |
| `number` | A number | `unit`, `min`, `max`, `step` | number |
| `date` | A calendar, or typed: `4 Mar 2027` | `min`, `max` as `2027-03-04` | `2027-03-04` |
| `time` | Hours and minutes to tap, or typed: `9:30`, `2pm` | `min`, `max` as `09:30` | `09:30` |
| `datetime` | Both | `min`, `max` as `2027-03-04T09:30` | `2027-03-04T09:30`, in the user's time zone, which the answers name |
| `ideas` | A board of sticky notes: list ideas, get them rated by you, then mark keep, maybe or drop and choose one. See `brainstorm-board` | `options`, `review: false` to skip the rating | `{"<idea id>": "keep"}`; the choice is in `final`, groups and reasons in `board` |
| `mockup` | Live previews side by side, at desktop, tablet and phone size | `options` with `html` or `file`; `css` or `cssFile` shared by all; `device` | option id |

An option has `id` and `label`, and may have `hint` (text, or `plain` and `verbose`), `pros`, `cons`, `recommended` and, for `single` and `multi`, `figure`.

`clarify` takes `plain` (up to 220 characters), `balanced` (up to 350) and `verbose` (160 to 700). `check` warns when one is missing or repeats another. If no question has a `balanced` text, the page leaves "Balanced" out of the switch.

## Figures

`figure` goes on a question, on an option of `single` or `multi`, or on a reply. One of:

```json
{ "flow": ["Sensor", "Gateway", "Dashboard"], "here": 1 }
```

```json
{ "file": "figures/layout.svg", "alt": "The gateway sits between the PLC and the hub.", "caption": "Optional line." }
```

- `flow` steps and `caption` can be text, or `plain` and `verbose`. Steps stack on a phone.
- `file` is SVG, PNG, JPEG, WebP or GIF, up to 300 KB. Or write the drawing in `svg` directly. `alt` is required and says what the picture shows, not that it is one.
- An SVG needs a `viewBox`. Draw 1.5 px lines, few labels, at 14 px or more at the size shown. Use the page's colours so it works in light and dark: `var(--ink)`, `var(--muted)`, `var(--line)`, `var(--surface)`, `var(--accent)`, and `var(--teal)`, `var(--orange)`, `var(--purple)` to tell layers apart. Nothing in it can run or load.

## Questions that depend on answers

`showIf` hides a question until a condition holds:

| Condition | True when |
|---|---|
| `{"q": "host", "is": "cloud"}` | that single answer |
| `{"q": "host", "in": ["cloud", "edge"]}` | any of these |
| `{"q": "needs", "has": "alarms"}` | a multiple choice includes it, or an idea is kept |
| `{"q": "needs", "isNot": "alarms"}` | answered, without it |
| `{"q": "users", "gt": 50}` or `"lt"` | a number is above or below |
| `{"q": "host"}` | answered at all |
| `{"all": […]}`, `{"any": […]}` | combinations |

Use `"other"` as the value for "Something else".

`dependsOn: ["users"]` does not hide anything. It asks the user "is this still right?" when that earlier answer changes. Questions in `showIf` count as dependencies already.

## Where a question came from

`from` puts a question on the map under what led to it: a name of something the user wrote, a question id for its answer, or `{"to": "home:comment", "why": "It decides the second step."}` to add your reason. It hides nothing; use `showIf` for that. `add` looks the name up and keeps the user's words with it, so the map stays true when they are edited or cleared later. Without `from`, a question hangs from the first answer in its `showIf`.

Names: `<question>:comment` (on all mockups), `<question>:comment:<option>` (on one screen), `<question>:why` (why they changed their mind), `<question>:history` (earlier answers; `clear` only), and the id of a note, idea, ask or comment on a part. `read` prints them once the user has sent.

## Turns

`opened`, `last` and `edits` in `session.json` are written by `add` and `unlock`. Do not write them yourself. `opened` is the last sending you dealt with; while the user's last one is newer, the page is locked and the server refuses changes. `add` hands back only a sending that `wait` or `read` has shown you. `edits` are your changes to what the user entered; each is applied once, and kept on record.

A page that answers by copy and paste is not locked, because it cannot be told to open again.

## What the page does by itself

Do not build or explain these: notes and other ideas, "Not sure yet", changes of mind with a reason and "Put it back", the lock while it waits for you, hiding what was answered in an earlier turn, comments on mockup parts, attachments, the map, light and dark, and the spec folder (`README.md`, `decision-map.md` once a question has `from`, `decisions/`, `open-points.md`, `notes.md`, `screens/`, `attachments/`). The spec shows the `hint` of a chosen option, so write hints that say what the choice means.

## Files a mockup may use

Inline HTML and CSS only. `data-part="Name"` on an element names it in comments. Scripts, outside images and network requests are blocked inside a mockup, except the Geist and Lato web fonts. Use inline SVG or `data:` images.

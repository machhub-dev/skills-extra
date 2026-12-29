# Session format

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
| `ideas` | A board of sticky notes: add, drag into named groups, mark keep, maybe or drop | `options` | `{"<idea id>": "keep"}`; groups, order and reasons are in `board` beside it |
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

## What the page does by itself

- **Change of mind.** Replacing an answer after moving on, or after sending, keeps the old one, asks for a reason (optional) and flags the answers that depended on it. "Put it back" undoes it.
- **Notes and other ideas**, on a question or loose. "Not sure yet" parks a question without losing the answer.
- **Comments on mockups**, on a clicked part, on a whole screen, or on all of them. They are sent whether or not a mockup is chosen.
- **The board** of an `ideas` question: notes can be dragged, or moved with the list on each note on a phone or by keyboard. Groups, marks and reasons go into the map and the spec.
- **One question at a time**, with Back and Next. The map and the steps lead back to any earlier question.
- **A sidebar for each question**: ask about it, add a note, suggest another idea. Earlier questions, answers and notes stay there.
- **The map** follows every answer.
- **The spec** is a folder of files that follows every answer too: `README.md` with a table of all decisions, `decisions/` with one file per group, `open-points.md`, `notes.md`, and the chosen mockups in `screens/`. It shows the `hint` of a chosen option, so write hints that say what the choice means. `qa.mjs spec` writes the same folder to disk.
- **Light and dark**: starts on the device's setting, with a button to switch.

## Files a mockup may use

Inline HTML and CSS only. `data-part="Name"` on an element names it in comments. Scripts, outside images and network requests are blocked inside a mockup, except the Geist and Lato web fonts. Use inline SVG or `data:` images.

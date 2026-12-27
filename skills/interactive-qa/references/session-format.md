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
  "replies": [{ "to": "<ask id>", "plain": "…", "technical": "…" }],
  "summary": { "text": "The decision in a sentence or two." }
}
```

- `id`: answers belong to this id. Keep it for the whole session; a new id starts empty.
- `tone`: `plain`, `balanced` or `technical`. Only the starting point; the user can move it.
- `kind`: `decide` (default), `brainstorm` or `app`. `app` requires at least three mockups in every mockup question.
- `groups` become the numbered steps on the page.

## Questions

Every question has `id`, `type`, `title` and `clarify`. All may have `group`, `optional`, `showIf`, `dependsOn` and `figure`.

| Type | The user sees | Extra fields | Value |
|---|---|---|---|
| `short` | One line of text | `placeholder`, `maxLength` | text |
| `long` | A text box | `placeholder` | text |
| `single` | Pick one | `options`, `other: false` to remove "Something else" | option id, or `{"other": "text"}` |
| `multi` | Pick several | `options`, `min`, `max`, `other` | list of the above |
| `number` | A number | `unit`, `min`, `max`, `step` | number |
| `date` | A date | `min`, `max` as `2027-03-04` | `2027-03-04` |
| `time` | A time | `min`, `max` as `09:30` | `09:30` |
| `datetime` | A date and time | `min`, `max` as `2027-03-04T09:30` | `2027-03-04T09:30`, in the user's time zone, which the answers name |
| `ideas` | Keep, maybe or drop for each; they can add their own | `options` | `{"<idea id>": "keep"}` |
| `mockup` | Live previews side by side, at desktop, tablet and phone size | `options` with `html` or `file`; `css` or `cssFile` shared by all; `device` | option id |

An option has `id` and `label`, and may have `hint` (text, or `plain` and `technical`), `pros`, `cons`, `recommended` and, for `single` and `multi`, `figure`.

`clarify` takes `plain` and `technical`, and optionally `balanced`. Without it, "Balanced" shows the plain text.

## Figures

`figure` goes on a question, on an option of `single` or `multi`, or on a reply. One of:

```json
{ "flow": ["Sensor", "Gateway", "Dashboard"], "here": 1 }
```

```json
{ "file": "figures/layout.svg", "alt": "The gateway sits between the PLC and the hub.", "caption": "Optional line." }
```

- `flow` steps and `caption` can be text, or `plain` and `technical`. Steps stack on a phone.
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
- **The map and the summary** follow every keystroke.

## Files a mockup may use

Inline HTML and CSS only. Scripts, outside images and network requests are blocked inside a mockup, except the Geist and Lato web fonts. Use inline SVG or `data:` images.

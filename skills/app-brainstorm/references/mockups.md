# Mockups worth comparing

A mockup is an HTML file with inline CSS. The page shows it as a live preview without scripts or network. Write the body only: no `<html>`, no `<head>`.

## Make them differ

Pick a different answer to "what does the eye land on first?" for each:

| Approach | First thing on the screen | Suits |
|---|---|---|
| **Status first** | The state of every machine, order or room | Watching, shared screens |
| **Queue first** | A list of work, with one item open beside it | Handling many items a day |
| **Task first** | One question or step at a time, large controls | Phones, gloves, rare use |
| **Time first** | A shift, a week, a sequence | Planning and handover |
| **Place first** | A floor plan or a line drawn in order | People who think in locations |
| **Number first** | One figure against its target, then what drives it | Managers, daily meetings |

For a phone-first app, set `"device": "phone"` and design at 390 px. Every mockup still has to hold at all three sizes: the user can switch.

A desktop mockup has to work on a 14-inch laptop, which leaves about 1280 × 700 for the app. Everything needed for the main job, and its main action, is in view there without scrolling.

Test yourself: cover the labels and squint. If two look alike, replace one.

## Make every part clickable

The user clicks a part to comment on it. That works with any HTML, and better if you:

- give each thing one element of its own: one card, one row, one button. Do not draw several into one block or one image.
- put `data-part="Filler 2 card"` on the main areas. That name shows in the comment instead of the part's text.

## Keep the rest the same

- **Same content everywhere:** the same machines, people and numbers, so the user compares layouts and not data.
- **Real content:** names and units from the user's own words. No lorem ipsum, no "Item 1".
- **Not a perfect day:** at least one fault, one thing overdue, one long name. That is when the layout is tested.
- **Same finish.** A rough one next to a polished one is not a fair choice.
- **Honest.** Show only what the first version could do. If a part needs something not agreed yet, say so in `cons`.

## MACHHUB's look

[`../templates/mockups/machhub.css`](../templates/mockups/machhub.css) carries the design system: Geist and Geist Mono, the blue `#155DFC`, light and dark, corner radii of 14 for panels and 10 for controls, hairline borders, and the compact App sizes below. Copy it next to your mockups and name it in `cssFile`. Its classes:

| Class | For |
|---|---|
| `bar`, `brand` | The app bar. `<div class="brand">MACHHUB</div>`, then the app's name. |
| `btn`, `btn quiet` | Actions. One blue button per screen; the others are `quiet`. Add `main` for the main action of a step, `small` in a toolbar or a row. |
| `card`, `field`, `tab`, `tab on` | Panels, form fields, filters |
| `item`, or a plain `table` | Rows of a list or a table |
| `touch` | Around the whole mockup, for a touch screen wider than a tablet |
| `state running`, `warning`, `fault`, `planned` | Machine or process state: a dot and a word |
| `kpi` | A large figure with its label |
| `row`, `grow`, `muted`, `small`, `mono` | Layout and text |

Sizes come with the classes. In a mockup's own styles, stay on the same scale:

| Part | Size |
|---|---|
| Screen title (`h1`), one per screen | 22px |
| Panel, card or dialog heading (`h2`) | 17px |
| Running text | 15px |
| Buttons, fields, tables, lists | 14px |
| Hints (`small`) | 13px |
| Buttons and fields | 36px tall, `small` 32px, `main` 40px |
| Table and list rows | 36px or taller |
| Panel padding, gap between fields and cards | 16px, 12px |

On a touch screen every control and row is 44px tall. That is automatic up to 1024px wide, so the tablet and phone previews have it. A panel PC is often wider: wrap its mockup in `<div class="touch">`. For a height of your own use `var(--control)`, `var(--control-sm)`, `var(--control-lg)` or `var(--item)`, which follow along. If people find the text small, offer a size setting in the app; do not raise these.

Rules that keep it MACHHUB:

- Green, amber and red are for machine and process state only. Not for buttons, branding or charts.
- Colour never carries meaning alone. There is always a word.
- Charts use blue, then teal `#00BBA7`, orange `#FF6900`, purple `#9810FA`, in that order.
- No drop shadows on panels, no gradients, no emoji. Icons, where a label needs support, are Lucide at 16, 20 or 24 px.
- MACHHUB is always in capitals.

An app with the customer's own brand: keep the layout and the state colours, and change `--blue` and `--accent` in your copy.

An operator screen that controls equipment follows ISA-101 instead: grey, with colour only for what is abnormal. Read `scada-hmi-basics` before drawing one.

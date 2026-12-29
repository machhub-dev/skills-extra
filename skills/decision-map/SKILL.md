---
name: decision-map
description: "Map a decision live as the user makes it: which choices lead where, paths not taken, changes of mind with their reasons, open points, and the decision record at the end. Runs on the interactive-qa page and writes a decision record. Use when someone has to choose between options that affect each other, compare trade-offs, untangle a complicated decision, record why something was decided, or asks for a decision map, decision tree, decision log or ADR."
license: MPL-2.0
metadata:
  related_skills: "interactive-qa, think-first, brainstorm-board, app-brainstorm"
---

# Decision map

The page from `interactive-qa` draws the map by itself. Your work is to shape the questions so that the map shows how the decision really hangs together. Read `interactive-qa` first; it runs the session.

## 1. Find the shape

Write down, before any question:

1. **The decision**, as one sentence that starts with a verb. This is the `goal`.
2. **What is already fixed.** State it in the goal or a group's `about`. Do not ask it again.
3. **The choices**, and which ones close or open others.

Order them so that the choice that closes the most doors comes first. A user who answers three questions and stops should have settled the three that matter most.

## 2. Turn the shape into the map

| In the decision | In the session | On the map |
|---|---|---|
| A choice only matters after another one | `showIf` | A branch that starts at that option |
| A choice can become wrong when another changes | `dependsOn` | "check again" when it does |
| A question came up because of what they said or chose | `from` | A branch that starts at their words |
| Real alternatives | `options`, two to five | One stub per path not taken |
| Not known yet | Leave it to "Not sure yet" | An open ring |

- Give each option its price: one line in `cons` for the option you recommend too. A choice with no downside listed is not a comparison.
- Write options that a sensible person would pick. No filler to make one look good.
- If two options differ in how parts connect or where things sit, give each a small `figure` drawn the same way. Otherwise use words.
- Keep a branch to three levels. Deeper means it is two decisions; split the session.
- Do not use a score or a weighting unless the user asks. Numbers hide the reason.

## 3. While they decide

The map grows from what they say, not only from what they pick. Before you add a question, ask which comment, note or answer made it necessary, and name that in `from`. If nothing did, you probably do not need the question. When a branch turns out wrong, prune it: `remove` its questions, `clear` answers that no longer mean the same, and say `why`.

After each `wait`, look at three things in this order:

1. **Check again.** An earlier answer changed under these. Tell the user what the change means for each, or confirm in one line that nothing else moves.
2. **Changed.** The reason is often a new constraint. If it is, it belongs in the goal.
3. **Contradictions.** Two answers that cannot both hold. Name both and ask which one gives way. Do not pick for them.

Refresh `summary.text` when the direction changes. It opens the spec, so do not leave it stale at the end.

## 4. Write the record

The page already keeps the details: every answer, what changed and why, what is open. Add one file, `decision.md`, to `files`, with only what the page cannot know:

```markdown
**Decision:** <one sentence>
**Because:** <the one or two answers that settled it>
**This rules out:** <what is now off the table>
**Look at it again if:** <the fact that would change it>
```

Save the folder with `qa.mjs spec`. If the repository keeps decision records, follow its format and folder for `decision.md`.

Done when someone who was not there could read the record and say what was chosen, what was given up, and what would reopen it.

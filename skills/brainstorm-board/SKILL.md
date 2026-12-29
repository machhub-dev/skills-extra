---
name: brainstorm-board
description: "Brainstorm on a sticky-note board that stays clear: agree on the problem, see distinct ideas as notes, add your own, drag them into named groups, keep, maybe or drop them, then narrow to one with reasons. Runs on the interactive-qa page, on every platform, with a live map. Works for one person, or for a team on the same network. Also for sticky notes, a whiteboard or a retrospective. Use when the user wants to brainstorm, explore options, generate ideas, think something through, or is stuck and needs directions to react to. For an app or a user interface, use app-brainstorm."
license: MPL-2.0
metadata:
  related_skills: "interactive-qa, decision-map, app-brainstorm"
---

# Brainstorm board

A brainstorm gets muddy when framing, inventing and judging happen at once. Here each is its own step on the page, and the user always knows which one they are in. Read `interactive-qa` first; it runs the session.

Set `"kind": "brainstorm"`. [`templates/brainstorm.json`](templates/brainstorm.json) is a full example; you do not need to read it.

## The steps

| Step | You send | The user does | Move on when |
|---|---|---|---|
| **Frame** | One question for the problem, one for what success looks like | Picks and corrects | You can say the problem in one sentence they accept |
| **Board** | One `ideas` question, six to ten ideas | Adds notes, drags them into groups, names the groups, marks keep, maybe or drop | Two to five are kept |
| **Stretch** | A second, smaller `ideas` question built from what they kept and added | Same | Nothing new is being kept |
| **Choose** | A `single` question with the finalists, `pros` and `cons` each | Picks one | One is chosen, or parked with a reason |
| **First step** | One question for what happens this week, and a date | Commits | There is a date |

Send Frame and Board together if the problem is already clear. Skip Stretch if the first round gave a clear winner. Never send Choose before you have read the board.

The page draws an `ideas` question as a board: your ideas are yellow notes, theirs are blue. Do not make groups for them; the grouping is their thinking. For a team, share the page on the network (`start --share`): everyone adds and moves notes on the same board, under their own name.

## Ideas worth reading

- **One line each:** what you would do, starting with a verb. The `hint` says why it might win, in under ten words. A user should read ten notes in a minute.
- **Different in kind, not in degree.** Cover at least four of these: the smallest version, the obvious one, the opposite, doing less or nothing, moving the work to someone else, borrowing from another field, the version without the main constraint.
- **No duplicates in new words.** If two ideas would lead to the same first week of work, merge them.
- **Do not judge on the board.** No recommended tag and no cons in an `ideas` question. That comes in Choose.
- **Their ideas count the same.** Carry every idea they added into the next step, in their words.

## Between steps

Say what you saw in one or two sentences, through `summary.text`: "You kept the three that need no new software. The open question is who keeps the count right." Then send the next step.

- **Read the groups.** They come back under "On the board", with the group, the mark and the reason for each note. A group name is often the real theme: use it in the next question. A group with nothing kept, or a note with no mark, is worth a question.
- **Play the missing colleagues.** On a retrospective, others would add notes. In Stretch, add ideas that fill a thin group or argue with the largest one.
- Look at what they dropped as well. Three dropped for the same reason is a constraint: name it and ask.
- If they keep everything, ask which one they would do if they could do only one.
- If they drop everything, the frame is wrong. Go back to it.
- Say so when you think an idea they like will not work, and why, in one line in `cons`.

## End

Close as `interactive-qa` says. In chat, give the choice, the runner-up and what would make you switch, and the first step with its date.

Done when one idea is chosen or deliberately parked, the first step has a date, and nothing the user added has gone missing without a word.

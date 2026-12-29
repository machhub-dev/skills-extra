---
name: brainstorm-board
description: "Brainstorm on a sticky-note board that stays clear: agree on the problem, see distinct ideas as notes, add your own, have the assistant rate, sort and group them all, then mark them yourself and make the final choice. Runs on the interactive-qa page, on every platform, with a live map. Works for one person, or for a team on the same network. Also for sticky notes, a whiteboard or a retrospective. Use when the user wants to brainstorm, explore options, generate ideas, or is stuck and needs directions to react to. For an app or a user interface, use app-brainstorm."
license: MPL-2.0
metadata:
  related_skills: "interactive-qa, think-first, decision-map, app-brainstorm"
---

# Brainstorm board

A brainstorm gets muddy when inventing and judging happen at once. Here they are separate steps on one page. Read `interactive-qa` first; it runs the session. Set `"kind": "brainstorm"`. You do not need to read the example, [`templates/brainstorm.json`](templates/brainstorm.json).

## The steps

| Step | Who | What happens |
|---|---|---|
| **Frame** | User | One question each for the problem, what success looks like, and the limits nothing may break |
| **List** | User | One `ideas` question with six to ten of your ideas. They add theirs. Nobody marks anything yet |
| **Rate** | You | They press "Send for rating". You score, recommend, sort and group every idea |
| **Decide** | User | They mark each idea keep, maybe or drop beside your rating, then make the final choice on the board |
| **First step** | User | You add one question for what happens this week, and a date |

If `think-first` left a brief, it is the frame: skip those questions and rate against the brief.

Send Frame and List together: the page asks them in order. Put the limits before the ideas, because you rate against them. The page enforces the order of List, Rate and Decide; `"review": false` on the question turns that off and is only for a page nobody will rate.

## Rate

`wait` returns with "Ideas to rate", a request id and an id per idea. Answer in one go:

```json
{"reviews":[{"to":"<request id>","summary":"What you recommend and what it depends on.",
  "groups":[{"name":"Better counts","ideas":[{"id":"scan","score":4,"why":"Fixes the wrong counts, but needs scanners.","pick":true}]}]}]}
```

Send it with `add`, which refuses it if an idea is missing or listed twice, then `wait` again. In an artifact the page usually gets the ratings itself. In a chat without a shell, give this JSON as one code block for the user to paste into the page.

- **Judge against the frame:** the problem, the measure and the limits. An idea that breaks a limit scores 1 or 2, and `why` says which limit.
- **Use the whole scale.** 5 is do it first, 1 is not worth it. If everything scores 3 or 4, you have not decided.
- **`why` is the one deciding reason or risk**, up to 120 characters.
- **`pick` one or two.** Not more.
- **Two to five groups**, named after what the ideas share. Best group first, best idea first in each.
- **Rate their ideas as strictly as your own**, and do not reword them.

Your rating is a second opinion. If they choose something you rated low, follow it, and name the risk once.

If they add ideas afterwards, they can send the board again. Rate all of it, and keep the group names that still fit.

## One person, unless they say otherwise

Assume the user works alone. Do not offer to share, and do not start with `--share`, until they say that others should take part. Then `start --share` gives a link for the others: everyone adds ideas to the same board, each guest marks for themselves, and the marks come back per person. Only the user can send the ideas for rating and make the final choice. If the others split, say so and ask; do not count votes for them.

## Ideas worth reading

- **One line each:** what you would do, starting with a verb. The `hint` says why it might win, in under ten words. A user should read ten notes in a minute.
- **Different in kind, not in degree.** Cover at least four of these: the smallest version, the obvious one, the opposite, doing less or nothing, moving the work to someone else, borrowing from another field, the version without the main constraint.
- **No duplicates in new words.** If two ideas would lead to the same first week of work, merge them.
- **Do not judge while they list.** No recommended tag and no cons in an `ideas` question.

## After they decide

- They kept everything but chose nothing: ask which one they would do if they could do only one.
- They dropped everything: the frame is wrong. Go back to it.
- Several dropped for the same reason: that is a limit. Name it.
- The final choice is clear: do not ask about it again. Add the first step.

## End

Close as `interactive-qa` says. In chat, give the choice, the runner-up and what would make you switch, and the first step with its date.

Done when one idea is chosen or deliberately parked, the first step has a date, and nothing the user added has gone missing without a word.

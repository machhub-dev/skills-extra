---
name: think-first
description: "Think a goal through before any planning: find the real problem, question the assumptions, look at it from every side, and end with a short brief and a clear verdict: go ahead, change the goal, or find something out first. Asks only about the gaps that could change the direction, on the interactive-qa page. Use before planning or starting something large, costly, risky or hard to undo, when a request names a solution but not the problem, or when the user says think first, think it through, question this, challenge my idea, stress-test my plan, or what am I missing. Not for small or clear tasks."
license: MPL-2.0
metadata:
  related_skills: "interactive-qa, brainstorm-board, decision-map, app-brainstorm"
---

# Think first

A good plan for the wrong problem is still wrong. This comes before the plan: is this the right thing to do, and what must be true for it to work? Do not plan here, and do not offer solutions. Read `interactive-qa` first; it runs the session. You do not need to read the example, [`templates/think-first.json`](templates/think-first.json).

**Skip it** when the task is small, easy to undo, or already clear. Say so in one line and do the task.

## 1. Think before you ask

Read what you already have: the request, files, earlier decisions. Then go through these angles yourself. Do not show the user the list.

| Angle | Ask yourself |
|---|---|
| **Problem** | What is going wrong, for whom, how often? Is the request a solution in disguise? |
| **Cause** | Is this the cause, or a sign of something else? |
| **Nothing** | What happens if nobody does anything? |
| **People** | Who gains, who loses, who has to change how they work, who can say no? |
| **Assumptions** | What must be true for this to work? Which of those has nobody checked? |
| **Limits** | Money, time, safety, law, and what may not change |
| **Links** | What does it depend on, and what depends on it? |
| **Failure** | It is six months later and this failed. What happened? |

Sort what you find: **known** (someone said it, or you checked), **assumed**, **unknown**. Keep a gap only if its answer could change the direction. Look up what you can look up.

## 2. Ask about the gaps

Three to five questions first, never more than eight in all. The one most likely to change everything comes first.

- **Start with the problem, not their solution.** They said "a second warehouse"; ask what goes wrong today.
- **Offer your best guess** as a recommended option, with the reason in its `hint`. If you have no reason, recommend nothing.
- **Always give a way to say "we do not know".** On a fact, add an option such as "Nobody has checked". That is a finding, not a gap in the form.
- **One question on doing nothing**, unless the answer is obvious.

## 3. Challenge once

After `wait`, take the one or two assumptions that carry the most weight and have the least behind them. Add a question for each, `from` the answer it rests on, that names the assumption, what speaks against it, and what would follow: "You expect space to run out. A third of the stock has not moved in a year. Could clearing it be enough?"

- Challenge the idea, never the person.
- Use only facts they gave or you checked. Otherwise ask it as a question, without a figure.
- If they hold to it with a reason, accept it and write the reason down. If they hold to it without one, record it as an assumption to check. Do not ask again.

Nothing worth challenging? Say so and go on.

## 4. Let them give the verdict

Add one last `single` question, with your recommendation and its reason. List the facts it rests on in `dependsOn`, so the page asks again if one of them changes.

| Option | When |
|---|---|
| **Go ahead** | The problem is real, and no open assumption could sink it |
| **Change the goal** | The answers point to a different or smaller problem. Put the new goal in the option, in one sentence |
| **Find out first** | One unknown decides everything. Name it, and the cheapest way to find out |
| **Stop** | Doing nothing is good enough |

Offer only those that fit, at least two. If they choose against your advice, follow them and put the risk in the brief.

## 5. Write the brief

One file, `spec/brief.md`, at most a page. Leave out a line that has nothing in it.

```markdown
**Goal:** <one sentence: the change wanted, not the solution>
**Verdict:** <go ahead, change the goal, find out first, or stop, and why>
**Problem:** <what goes wrong, for whom, how often>
**Known:** <facts, each with where it came from>
**Assumed:** <each with how to check it, and what breaks if it is wrong>
**Limits:** <what may not change>
**Risks:** <the two or three that matter, each with its first warning sign>
**Out of scope:** <what this is not about>
```

Close as `interactive-qa` says. In chat, give the verdict and its reason, the assumption to check first, and the next step.

## 6. Hand over

The brief is the starting point for what comes next. Do not ask again for anything it answers.

- Several ways to do it: `brainstorm-board`, with the brief in place of its Frame step.
- Choices that hang together: `decision-map`.
- An app: `app-brainstorm`.
- One clear way: plan it.

Do not start the next step until the user agrees.

**On a plan that already exists**, do the same, with the plan as the request: start from Failure and Assumptions, and list in the brief what to change in the plan.

Done when the user has given a verdict, every assumption that could sink the goal is in the brief with a way to check it, and nothing in the brief is presented as fact that nobody said or checked.

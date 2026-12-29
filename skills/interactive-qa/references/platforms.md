# Opening the page on each platform

`qa.mjs` below means `node <skill>/scripts/qa.mjs`. The same page works everywhere. What differs is how answers come back:

| Way | Answers reach you | New questions reach the user |
|---|---|---|
| Local page | At once, through `wait` | At once, through `add` |
| Claude artifact | When you read the database, after the user says they are done | At once, when you write to the database |
| Canvas or plain file | When the user pastes them | When you change the page's session block |

## Local page

Works when the browser and your shell are on the same computer.

- **Claude Code desktop.** Run `start`, then open the URL in the Browser pane with your browser tool. If the pane only takes configured servers, add `node <skill>/scripts/qa.mjs serve <session.json> --port 4747` to `.claude/launch.json`, then open the URL that `start` prints; it includes the token.
- **ChatGPT or Codex desktop app.** The built-in browser needs the Browser plugin; ask for it with `@Browser`. In a cloud task, `localhost` is the task's computer: check that the user can see the page before relying on it, or use a plain file.
- **Antigravity.** Run `start` and open the URL in its browser.
- **A terminal only** (Claude Code, Codex or Gemini CLI). `start --open` uses the user's own browser.

If your tool kills background processes when a command ends, run `serve` as a background task instead of `start`. Port 4747 is the default; if it is taken, another is used and printed.

The server listens on `127.0.0.1` only and refuses requests without the token in the URL. The page loads its fonts from Google Fonts and falls back to system fonts offline. Nothing else leaves the computer.

Attached files are saved in `<session>.files/` next to the session, up to 200 MB each.

## Claude artifact

For Claude in the cloud, on claude.ai or in Cowork, where the user cannot reach your `localhost`.

1. `qa.mjs build session.json -o page.html`. It contains the page and the first questions.
2. Publish `page.html` as an artifact. It starts private to the user.
3. Declare the capabilities `{"db": {}, "sample": {}, "assets": {}}` for it. `db` stores answers. `assets` stores attached files, up to 32 MB each: images, video, PDF, and text such as CSV or Markdown. The page shows the reason when a file is refused. `sample` lets "Ask about this" get a short answer from Claude inside the page, without a turn in the chat. Without them the page still works, with the Copy button.
4. Ask the user to say "done" in the chat when they have sent their answers.
5. Read the document `answers/main` from the artifact's database. Save it to a file and run `qa.mjs read session.json --answers answers.json` for the readable version. Attachments are listed with an asset id: read each with your asset tool (large ones in parts). To put them in the spec folder, run `spec`; it names the file to save each one as.
6. For follow-ups, `add` to your `session.json`, then write the output of `qa.mjs inline session.json` to the document `session/main`. The open page updates by itself. Do not republish for new questions: that reloads the page.

One artifact holds one person's answers. For several people, publish one each.

## Canvas or a plain file

For ChatGPT canvas, Gemini Canvas, or any chat that can show an HTML file.

**You can run code here:** `build`, then give the user the HTML file. This costs almost no output.

**You can only write into the canvas:** copy [`../templates/qa-session.html`](../templates/qa-session.html) into it exactly, and replace only the JSON in the block with `id="qa-data"`. Write `<` inside that block as `\u003c`. The page is about 100 KB, so do this once per session.

Because each round costs the user a paste:

- Put the whole conversation you can foresee in one page, and let `showIf` open the right questions.
- The user presses "Copy for the chat" and pastes. The text holds the readable answers and, at the end, a `json qa-answers` block with the full state.
- Attached files cannot travel with the pasted text. The page tells the user to add them to the chat themselves, and has "Copy image" for pasted screenshots. If a listed file did not arrive, ask for it.
- For another round, or to add the `files` of the spec, change only the session block. Previews can lose their storage when they reload, so put the pasted state in too: `{"session": {…}, "answers": {…}}`. `build --answers pasted.txt` does this for you.

If the preview blocks the clipboard, the page shows the text to copy by hand. If the preview shows nothing at all, offer the HTML file to open in a normal browser. If that fails as well, ask the questions in chat, a few at a time, with the same plain and verbose explanations.

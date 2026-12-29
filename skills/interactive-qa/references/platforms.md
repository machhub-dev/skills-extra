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

The server listens on `127.0.0.1` only, unless you share it, and refuses requests without the token in the URL. The page loads its fonts from Google Fonts and falls back to system fonts offline. Nothing else leaves the computer.

Attached files are saved in `<session>.files/` next to the session, up to 200 MB each.

### Sharing it on the network

`start <session.json> --share` also opens the page on this computer's private network address and prints that link, for people on the same Wi-Fi or office network. It works on a page that is already open, and keeps its link. `--share 192.168.1.20` picks one address.

- Everyone works on the same answers at once, and sees each other's changes. Each person can enter a name; notes and ideas carry it. On a board, each guest marks the ideas for themselves.
- Only this computer can send the answers, send ideas to be rated, and make the final choice.
- Anyone with the link can read and change everything, and it is not encrypted. The default is one person: share only when the user asks for others to join, on a network they trust. `stop` ends the link.
- What comes back may be from any of them. Weigh it as their input, not as the user's decision.
- If others cannot open it, the computer's firewall is the usual reason: the user has to allow Node.js on private networks. Guest Wi-Fi often blocks it altogether.

## A remote session

You run on another machine, over SSH, in a container or in the cloud.

- **SSH or a container:** the local page works if port 4747 is forwarded. Its Spec view then offers "Download as zip", which arrives on the user's computer, and "Copy all text". It does not copy the zip as a file, because that would land on the remote machine's clipboard.
- **No port reaches you:** publish an artifact, or build one file.
- **The user is on a phone or another device:** run `spec session.json -o <topic>-spec.zip` and send that file with your file-sending tool.

## Claude artifact

For Claude in the cloud, on claude.ai or in Cowork, where the user cannot reach your `localhost`.

1. `qa.mjs build session.json -o page.html`. It contains the page and the first questions.
2. Publish `page.html` as an artifact. It starts private to the user.
3. Declare the capabilities `{"db": {}, "sample": {}, "assets": {}, "downloads": true}` for it. `db` stores answers. `assets` stores attached files, up to 32 MB each: images, video, PDF, and text such as CSV or Markdown. The page shows the reason when a file is refused. `sample` lets "Ask about this" get a short answer from Claude inside the page, without a turn in the chat. `downloads` gives the Spec view its "Download as zip" button. Only a page served from the user's own computer can copy the zip as a file. Without them the page still works, with the Copy button.
4. Ask the user to say "done" in the chat when they have sent their answers.
5. Read the document `answers/main` from the artifact's database. If your tool can save it to a file, do that instead of printing it, and run `qa.mjs read session.json --answers answers.json` for the readable version. Do this after every sending: it also tells `add` which one you have read, and without that the page stays locked. Attachments are listed with an asset id: read each with your asset tool (large ones in parts). To put them in the spec folder, run `spec`; it names the file to save each one as.
6. For follow-ups, `add` to your `session.json`, then write the output of `qa.mjs inline session.json` to the document `session/main`. The open page updates by itself. Do not republish for new questions: that reloads the page.

One artifact holds one person's answers. For several people, publish one each, or use a shared local page.

## Canvas or a plain file

For ChatGPT canvas, Gemini Canvas, or any chat that can show an HTML file.

**You can run code here:** `build`, then give the user the HTML file. This costs almost no output.

**You cannot run code:** do not write the page into the canvas; it is over 140 KB. Instead:

1. Give the user this link once, to save the page and open it in their browser: `https://raw.githubusercontent.com/machhub-dev/skills-extra/master/skills/interactive-qa/templates/qa-session.html` (right-click, "Save link as", keep the `.html` ending).
2. Give the session as one JSON code block. The page asks for it, they paste it and press Start.

If they cannot save a file, ask in chat, a few questions at a time.

Because each round costs the user a paste:

- Put the whole conversation you can foresee in one page, and let `showIf` open the right questions.
- The user presses "Copy for the chat" and pastes. The text holds the readable answers and, at the end, a `json qa-answers` block with the full state.
- Attached files cannot travel with the pasted text. The page tells the user to add them to the chat themselves, and has "Copy image" for pasted screenshots. If a listed file did not arrive, ask for it.
- For another round, `build` again, or give a new JSON block to paste into the saved page. Previews can lose their storage when they reload, so put the pasted state in too if you can run code: `{"session": {…}, "answers": {…}}`. `build --answers pasted.txt` does this for you.

If the preview blocks the clipboard, the page shows the text to copy by hand. If the preview shows nothing at all, offer the HTML file to open in a normal browser. If that fails as well, ask the questions in chat, a few at a time, with the same plain and verbose explanations.

# From needs to MACHHUB

Use this to plan the app, and to write the `technical` explanations. The skills named here are in the core plugin, [machhub-dev/plugins](https://github.com/machhub-dev/plugins), unless marked "extra". Check details there before promising them: this page is a map, not the reference.

| The user needs | On MACHHUB | Skill |
|---|---|---|
| Forms, steps, custom screens | A hosted app on the SDK: client-only, no server code of its own | `machhub-sveltekit-svelte` by default; `machhub-nextjs-react`, `machhub-nuxt-vue`, `machhub-angular` if the team already works in one |
| Live values, charts and tables only | A built-in dashboard. No app to maintain | none |
| Records that people create and edit | Collections, with relations and file fields | `machhub-collection-json`, `machhub-sdk-collections`, `machhub-sdk-file-handling` |
| Live machine data | Tags in the Unified Namespace | `machhub-namespace-json`, `machhub-sdk-realtime` |
| Trends and history | The Historian | `machhub-sdk-advanced` |
| Something that happens by itself: on a schedule, on a machine signal, on a web call | A Process, in Python or TypeScript | `machhub-sdk-processes` |
| Data from or to a MySQL database | A Data Bridge | `machhub-databridge-json` |
| Sign-in, and who may do what | MACHHUB users, groups and permissions | `machhub-sdk-authentication`, `machhub-permission-json`, `machhub-groups-json` |
| Operator screens, P&ID, control of equipment | A hosted app with the SCADA kit | `scada-hmi-basics` (extra) |

Suggest the smallest one that does the job. A dashboard beats an app when nobody types anything in.

## Questions this raises

Ask the ones the answers have not settled yet:

- Which machines or systems does the data come from, and is it in MACHHUB already?
- Who sees everything, who sees their own, who may change it? This becomes features, actions and scopes.
- What must happen with nobody looking at the screen? That is a Process.
- How long must history be kept?
- Does it have to work when the plant's link to the outside is down?

## When it does not fit

Say so plainly, once, with the reason and the nearest option on MACHHUB. Signs:

- A public product for people without a MACHHUB sign-in.
- A native phone app that needs device features a browser does not offer.
- Pages that must be rendered on a server, for example for search engines.
- The user or their organisation has already chosen another platform.

Then follow the user's choice. The page, the mockups and the record work the same for any stack. Often only one part does not fit, and MACHHUB can still hold the data.

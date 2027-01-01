# Open tabs

Lets an agent tidy up beside its own chat: see which tabs are open there, and close the ones a person no longer needs. What the person opened themselves, or is writing in, stays.

![Before: three tabs the agent opened. The person says which one they need, and after it only that one is open](docs/before-after.png)

## Install

```sh
pi-roam plugin install git:github.com/j10t-dev/roam-open-tabs
```

Needs Pi Roam 1.12 or a newer 1.x. Listing and closing are off everywhere at first. Switch them on in a place's Settings, under **Agent tools**, **Open tabs**: for every chat at and below it.

## How it works

An agent opens a thing beside the chat with Roam's own `open`. This plugin adds the way back.

- **Only the tab goes.** The document, widget or view stays where it is and can be opened again. The chat itself is never listed or closed.
- **Every page is asked.** The question goes to each page that shows the chat now, a laptop's and a phone's. Each says what it has open and closes what it may.
- **Nobody there is fine too.** A person often writes and goes on to another chat. The agent then gets what was open when a page last showed the chat, and what it closes goes as soon as the person is back.
- **What the person opened stays.** Roam opens an agent's tab without showing it at once, and a person's straight away. The page remembers which it was, on that device, also after a reload.
- **What the person is writing in stays:** the tab with the cursor in a text, and one with a form field where something typed still stands. Roam keeps what is written in its documents and message boxes by itself.
- **A line for the agent,** where closing is switched on: open what the person should look at now, close what it opened and they no longer need, never open more than they asked to see.

## Limits

- Who opened the tabs that were there before the plugin came isn't known, nor on a device that shows the chat for the first time: the agent may close them. Nothing is lost by it, as they can be opened again.
- A page can't look inside an HTML widget. Text typed there counts only while the cursor is in it.
- A tab counts as the person's only on the device where they opened it. On another device the same tab can close.
- An agent's tab that was first looked at while the message box was not on the page counts as the person's, and stays.
- The agent is told the name of every tab, also of one that shows something it may not open.
- What was last open, and what is still to close, is forgotten when Roam restarts. With several devices, the first one that shows the chat again closes it, for itself alone.
- The page of someone who may only read a chat isn't asked.
- It reads marks of Roam's page that aren't part of its plugin interface: `data-coding-session` and `data-coding-view` on a chat's screen and its views, the row of tabs (`data-pane-tab`) while another tab covers the chat, and a thing's pane being named `thing:<id>`. Should they change, the agent gets no answer, wrong ids, or tabs close that someone is writing in. The tests check this in a real page: run them after an update.

## For agents

Both are for a session's main agent, in the namespace `j10t__open_tabs__tools`.

| Tool | What it does |
| --- | --- |
| `list({})` | Each tab's `id`, `name`, whether it is `inFront`, and why it `stays` if it would |
| `close({ tabs })` | Closes the tabs with these ids. Answers `closed`, `kept` with `why`, what is `stillOpen`, and `closesLater` while nobody is there |

An `id` is the id of the thing a tab shows, the one it was opened with. Roam's own views, such as a terminal, have one of their own. A `note` says when no page shows the chat, when one has to be reloaded first, or didn't answer within three seconds.

As with every set of Roam's tools, an agent that is Admin of a place can switch these there, with `make`, `config` and `switch` in the same namespace.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```

The tests open pages in Chrome or Chromium.

MIT.

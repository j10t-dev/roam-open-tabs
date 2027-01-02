# Open tabs

The tabs beside a chat belong to the chat. Its agent can open, close and arrange them at any time, also while nobody has the chat open, and the person finds them like that: after a reload, on another computer, on the phone.

![Before: three tabs the agent opened. The person says which one they need, and after it only that one is open](docs/before-after.png)

## Install

```sh
pi-roam plugin install git:github.com/j10t-dev/roam-open-tabs
```

Needs Pi Roam 1.12 or a newer 1.x. Each chat keeps its tabs from then on. The agents' own tools for it are off everywhere at first: switch them on in a place's Settings, under **Agent tools**, **Open tabs**, for every chat at and below it.

## How it works

Roam itself keeps the tabs beside a chat in each browser, and an agent's `open` reaches only the pages that are open at that moment. This plugin keeps them on the server, one arrangement per chat: which tabs, in which order they were opened, and which is in front.

- **What an answer names opens by itself.** A widget, document, board or 3D view that the agent calls by its name, a picture, PDF or page whose path it gives in backticks, the picture of a question it raised: each is a tab beside that chat when the answer is there, the first one in front, at most three. The agent calls nothing for it. Under the answer stands a button for each, which brings it to the front, also later.
- **It never pushes anything away.** Where the person went to a tab, it stays in front and the new one waits beside it with a dot. What they closed by hand stays closed; the button opens it. In another chat nothing moves, and what was named waits in front for when they come.
- **The tab in front can always be read.** Roam scrolls its row of tabs only for one picked from the row's menu. Here the row follows the tab in front, also when the panel gets narrower or a name gets longer.
- **Search finds what was made in any chat.** Type a name in Roam's Search (Ctrl+K, or Search in the sidebar): widgets, documents, boards and 3D views of every chat are listed with the chat they belong to, the newest first among equals. Picking one opens that chat with the thing beside it. Roam itself lists only those of the place you are in.
- **What a question showed goes when it is over.** Once it is answered, withdrawn or run out, the tabs it was shown with close beside every chat. One that a person opened, went to or scrolled in stays, and so does one that another open question shows.
- **An answer can't claim what isn't so.** One that points to something that can't be opened, or says that something is open while nothing is, goes back to the agent once before it stands. If it keeps to it, the person reads under the answer that the thing can't be opened.
- **Pages follow it.** A page that has the chat open changes at once. Any other does when it next opens the chat.
- **No tab goes by itself.** A device closes a tab only when somebody closed it, in the chat or on another device. What a device brings that nobody closed is added. A view whose plugin is being updated keeps its tab.
- **What a person does counts.** A tab they open, close or put in front by hand is kept the same way.
- **What a person opened no agent closes,** nor a tab they are writing in. Nothing comes in front of one they are writing in either, and the cursor stays where it is. While they only read, an agent may put something in front.
- **On a phone the chat stays in front.** The tabs are one tap away, in the row above it.
- **Roam's own `open` ends up in the same place,** so an agent that knows nothing of this plugin gets it right too, and a tab that was open already really comes to the front.
- **The answer is true.** Each tool, and a script that used Roam's `open`, ends with a sentence the agent can pass on: "in front on the page they have open now", or "will be in front when they open it".

## Limits

- Names are taken by sure signs only, because a wrong tab is worse than none: the thing was used in that run, belongs to the chat or is open beside another one, and the answer has its exact name or a link to it. So a thing called "the board" without its name isn't found, nor one from elsewhere that the run didn't touch and nobody has open.
- Only answers given since this version have buttons. They stand under the answer: Roam has no way for a plugin to make a word in it pressable.
- A tab shown without a question stays until somebody closes it: nothing says when it is done with.
- Scrolling inside an HTML widget can't be seen: the pointer resting on it for a moment counts as using it.
- Your move is known by name: opening it by its id beside a chat it belongs to brings its list forward, as one tab. Another plugin that shows one thing as two kinds of tab would still have both.
- A claim that something is open is known by common English wordings. Other languages and unusual wordings get through.
- How wide the chat is, splits, and an order made by dragging stay each browser's own. Roam has no way for a plugin to read or set them.
- On a device that didn't have a tab yet, the one in front stands last in the row.
- A terminal or the browser an agent opens while nobody is there isn't kept: Roam tells only open pages of those. An open file is kept, but shows only on the device where it was opened.
- What a device had open before it first shows a chat with this plugin is added to the chat's tabs. Nobody knows who opened it, so the agent may close it. Closing a tab loses nothing, what it showed is still there.
- Search lists things of other chats only for somebody with a role at the top of this Roam, such as its owner, and never those of archived chats. Files aren't things: to find a picture or a video, search the messages for its name.
- One chat has one arrangement: with several people in it, each moves the others' tabs too.
- A page can't look inside an HTML widget. Text typed there counts only while the cursor is in it.
- The page of someone who may only read a chat is left as it is. The agent is then told to have it reloaded, which doesn't help.
- It wraps the layout Roam draws around a chat, each row of tabs and the row under an answer, all by Roam's own tokens for them, and reads marks of Roam's page that aren't part of its plugin interface: `data-coding-session` and `data-coding-view` on a chat's screen and its views, the row of tabs (`data-pane-tab`) while another tab covers the chat, and a thing's pane being named `thing:<id>`. Run the tests after an update of Roam: they check this in a real page.

## For agents

Both are for a session's main agent, in the namespace `j10t__open_tabs__tools`.

| Tool | What it does |
| --- | --- |
| `list({})` | The tabs: each one's `id`, `name`, whether the person can see it now (`inFront`), and who opened it |
| `arrange({ open?, close?, front? })` | Closes, opens and puts in front in one call. Left out, `front` is the last of `open`; a `front` that isn't open is opened |

Both answer `tabs`, `kept` (what it was to close and didn't, and why) and `say`. An `id` is the id of the thing a tab shows. Roam's own views, such as a terminal, have one that only `list` gives.

As with every set of Roam's tools, an agent that is Admin of a place can switch these there, with `make`, `config` and `switch` in the same namespace. The switch `close` is `arrange`'s.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
git config core.hooksPath scripts/hooks   # once: a push then runs the check and the tests, and stops if one fails
```

The tests open pages in Chrome or Chromium.

MIT.

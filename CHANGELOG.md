# Changelog

## [0.5.1]

### Fixed

- A thing picked in Search, or reached by a link, stays in front. Before, in a chat where an agent had changed the tabs since the last visit, it closed or went behind at once.
- A box ticked in a tab no longer counts as writing in it: agents' tabs waited there until the page was loaded again.
- A thing that a person opened by hand is found by its name when another chat's answer names it.
- An answer that names a new thing opens it, also when the agent has just closed an older one of the same name.

## [0.5.0]

- Search finds widgets, documents, boards and 3D views of every chat by their names, and opens them beside their chat.

## [0.4.0]

- The title of the tab in front is always in sight in its row: after an agent's change, a reload, a narrower panel, or a new tab beside it.
- Your move is one tab, whether it is opened from its button, by its id or by an agent.
- Once a question is over, the tabs it was shown with close, unless a person opened or touched them.

## [0.3.1]

- What an answer names while nobody has the chat open waits in front for when they come, also where they had chosen another tab before they left.

## [0.3.0]

- What an agent's answer names opens by itself beside that chat, the first one in front, without the agent calling anything. Under the answer stands a button for each, which brings it forward, also later.
- What the person went to stays in front, and what they closed by hand stays closed.
- An answer that points to something that can't be opened, or claims that something is open while nothing is, goes back to the agent before it stands.
- A tab is brought to the front without being drawn anew.

## [0.2.2]

- No tab goes by itself any more: what a device had open from before is added to the chat's tabs, where it used to make way for those of the first device. A view keeps its tab while its plugin is updated. A tab closed before this version may come back once on each device that still has it.
- A tab can be closed before the device that has it has been there: it goes when it comes.
- With several pages open, `say` tells which one it means: the computer, the phone, the big or the small window.

## [0.2.1]

- `arrange` takes an empty `open` or `close` as nothing to do.

## [0.2.0]

- The tabs beside a chat are kept on the server, one arrangement per chat: they survive a reload, a restart and another device, and an agent can change them while nobody has the chat open.
- `arrange` opens, closes and puts in front in one call. It takes the place of `close`.
- Every answer says where the tab really is, in words an agent can pass on. So does a script that used Roam's own `open`, whose tabs are kept too and really come to the front.
- Works while another tab covers the chat, and says when a page has to be reloaded first.

## [0.1.0]

- Two tools for a session's agent: list the tabs open beside its chat, and close some of them.

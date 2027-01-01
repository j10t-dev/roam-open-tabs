# Changelog

## [0.2.1]

- `arrange` takes an empty `open` or `close` as nothing to do.

## [0.2.0]

- The tabs beside a chat are kept on the server, one arrangement per chat: they survive a reload, a restart and another device, and an agent can change them while nobody has the chat open.
- `arrange` opens, closes and puts in front in one call. It takes the place of `close`.
- Every answer says where the tab really is, in words an agent can pass on. So does a script that used Roam's own `open`, whose tabs are kept too and really come to the front.
- Works while another tab covers the chat, and says when a page has to be reloaded first.

## [0.1.0]

- Two tools for a session's agent: list the tabs open beside its chat, and close some of them.

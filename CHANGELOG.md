# Changelog

## 0.4.5

- `delete_message` accepts `as_admin` to request deletion of another member's group message within 48 hours. When an otherwise eligible new delete reaches the live group check, a number without admin rights gets 403 `not_group_admin` and nothing is sent. See the [sending guide](https://hellohop.app/docs/messages#delete-a-message-for-everyone) for the delete checks.

## 0.4.4

- Read-only tools `lookup_lid`, `lookup_phone` and `recent_sends`: look up the LID for a phone number, look up the phone number for a LID, and read recent send outcomes for your channel.
- `channel_status`: `stand_down` is an optional reporting object with `code` and `since`. This reports an event and adds no linking or sending restriction.
- `list_chats` returns `name` and `type` (`group` or `dm`). Search by `name` before applying `limit`. Group names can lag up to 1 hour while the channel is connected.
- `read_messages` accepts `after` to poll newer stored messages oldest first, with `next_after` for continuation. Combine it with `before` for an exclusive bounded range; keep the previous cursor on empty polls.

## 0.4.3

- The new direct dependencies exist only to raise transitive security floors: fresh installs now resolve patched versions of the process-spawning and HTTP-parsing packages the MCP SDK pulls in.
- New edit_message tool: replace the text of a message this channel sent less than 15 minutes ago.
- With sending off, a send tool call returns sending_disabled with the exact variable to set.
- Rate-limit (429) responses pass their error code through to the client.
- Publish guards: tests that refuse a release whose version, lockfile, brand constant or registry manifest disagree.
- Removed an internal path reference from a source comment.
- README keeps the directory listing badge; the package author link carries campaign tags.
- Export tooling refuses obfuscated private names and exports that do not advance the mirror version.

## 0.4.2

- `edit_message`, `delete_message`, `react` and `unreact` now carry `destructiveHint: true`. The `check_numbers` description is neutral: it no longer quotes a sandbox allowance figure or says what the checker is included with.
- Added the opt-in `edit_message` tool for text messages this channel sent less than 15 minutes ago.

## 0.4.1

- Package author is now HelloHop <info@hellohop.app>. No code changes.

## 0.4.0

- Upgrade Zod to ^4.6.6 (GHSA-mrhx-c7xc-m3w5) and use its native v4 schemas while preserving tool input schemas.
- Credential-free startup: the server now starts without `GATEWAY_API_TOKEN` and `GATEWAY_CHANNEL_ID`, so directories and agents can inspect it before anyone configures a channel. Tools that need them return the existing `not_configured` refusal without making an API request. Malformed nonempty settings still fail at startup.

## 0.3.4

- The server now starts without `GATEWAY_API_TOKEN` or `GATEWAY_CHANNEL_ID`. Until both are set, tools return `not_configured` without making an API request. Malformed nonempty settings still fail at startup.

## 0.3.3

- Published package no longer ships source maps (dist/*.js only). Removed an internal path reference from a source comment. No behaviour change.

## 0.3.2

- New tool `check_numbers`: start a number check from a short list, or read one by `job_id`. It is registered without `GATEWAY_ALLOW_SEND` because it sends no message. Checks run in the background, spaced out, on non-sandbox channels for accounts with an active non-sandbox channel.
- SDK floor raised to ^1.32.2.

## 0.3.1

- HelloHop MCP server, published as hellohop-mcp.
- Default API URL: https://api.hellohop.app/v1.
- MCP Registry name: app.hellohop/hellohop.

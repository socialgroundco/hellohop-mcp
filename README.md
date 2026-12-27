[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/socialgroundco/hellohop-mcp)
# hellohop-mcp

HelloHop is an independent WhatsApp API for developers: send and receive messages, automate groups and communities, and get signed webhooks.

**Requires Node.js 22 or later** (check with `node -v`).

This is the HelloHop MCP server. It lets an MCP client (for example Claude Desktop, Claude Code or Cursor) work with one channel of the public API: read the channel's status, the chats it has observed, recent messages, its groups and communities, and a contact. Sending (a text, media by URL, a poll, a reaction) is **off by default** and available only when you turn it on. Docs: https://hellohop.app/docs/mcp?utm_source=github&utm_medium=readme&utm_campaign=mcp-readme. HelloHop is not affiliated with or endorsed by WhatsApp or Meta.

## Install

1. **Link your WhatsApp number in the console.** [Get the free sandbox](https://hellohop.app/?utm_source=github&utm_medium=readme&utm_campaign=mcp-readme): sign in with your email, press **Link your number** on the channel's row (also **Link number** in its menu), then scan the QR code in WhatsApp or use the pairing code.
2. **Copy your channel ID, not your phone number.** It is the ID printed under the channel's name on its row, with a copy button beside it.
3. **Create your API key.** Right after the number connects, press **Create API key** and copy the key; it is shown only once. Later, use that number's **Settings** (**Create API key** or **Replace key**).
4. **Add the server to your client** with those two values: [Claude Desktop](#claude-desktop), [Claude Code](#claude-code), [Cline](#cline) or [Cursor](#cursor). Replace `<YOUR_API_KEY>` and `<YOUR_CHANNEL_ID>`, angle brackets included.

Your client starts the server with this command, so there is no separate install step and you do not need to run it yourself:

```sh
npx -y hellohop-mcp
```

The examples do not name a version. To stay on one version, write `hellohop-mcp@0.4.5` in place of `hellohop-mcp`.

What to expect: the server reads only the chats and messages your channel has seen since you linked it. Groups and communities are read from WhatsApp when you ask. `check_numbers` is always on and sends no message. `get_contact` needs a connected channel. Sending is off until you set `GATEWAY_ALLOW_SEND=1`.

**Enable sending (optional):** set `GATEWAY_ALLOW_SEND=1` in the server's environment; each client section below shows the exact line. It is off by default so that text in messages the agent reads cannot make it send from your number. Read the cautions further down this page before you turn it on.

## Tools

| Tool | Request | Notes |
|---|---|---|
| `channel_status` | `GET {base}/sessions/{channel}` | `include_safety: true` also reads `GET {base}/sessions/{channel}/safety`. |
| `list_chats` | `GET {base}/sessions/{channel}/chats` | `name` filters the channel's observed chats before `limit` (default 100). Items have `name` (or `null`) and `type` (`group` or `dm`). Group names can lag up to 1 hour while the channel is connected. |
| `read_messages` | `GET {base}/sessions/{channel}/chats/{chat}/messages` | Up to `limit` messages (default 50, at most 500); `next_before` goes back as `before`. Poll newer messages oldest first with `after` set to `next_after`; keep the last cursor on empty pages. `chat` is sent as written, for example `15551234567@s.whatsapp.net`. |
| `check_numbers` | `POST {base}/sessions/{channel}/number-checks`; `GET {base}/sessions/{channel}/number-checks/{job_id}` and `GET {base}/sessions/{channel}/number-checks/{job_id}/results` | Check that your own contacts are still on WhatsApp. Pass `numbers` (1 to 50, with country codes), plus optional `refresh`, to start a background check; pass `job_id` instead to read progress and results, with optional `offset` (default 0), `limit` (1 to 2000, default 500) and `status` (an array of `pending`, `registered`, `not_registered`, `invalid`, `error`). Always available; sends no message. Checks are spaced out and each number has a daily check allowance. A check can be wrong or out of date and does not guarantee delivery. |
| `list_groups` | `GET {base}/sessions/{channel}/groups` | Asks WhatsApp; do not poll (a throttled number answers 429 `whatsapp_rate_limited`). |
| `get_group` | `GET {base}/sessions/{channel}/groups/{group}` | Asks WhatsApp. |
| `get_community` | `GET {base}/sessions/{channel}/communities/{community}` | Asks WhatsApp. |
| `list_community_subgroups` | `GET {base}/sessions/{channel}/communities/{community}/subgroups` | Asks WhatsApp. |
| `get_contact` | `GET {base}/sessions/{channel}/contacts/{who}` | The channel's stored contact entry; does not ask WhatsApp. |
| `lookup_lid` | `GET {base}/sessions/{channel}/lids/pn/{phone}` | Look up the LID for a phone number. Reads only mappings observed by the channel's current linked device. An unknown mapping returns 200 with `{}`. |
| `lookup_phone` | `GET {base}/sessions/{channel}/lids/{lid}` | Look up the phone number for a LID. The input must use `@lid`. An unknown mapping returns 200 with `{}`. |
| `recent_sends` | `GET {base}/sessions/{channel}/recent-sends` | Read recent send outcomes for this channel, newest first. Maximum `limit` rows (1 to 200, default 50). Message text, media, quoted content and contact names are absent. |
| `send_text` | `POST {base}/sessions/{channel}/messages/text` | Only when `GATEWAY_ALLOW_SEND=1`. Body `{to, text}`, plus `quoted` if given. |
| `send_media` | `POST {base}/sessions/{channel}/messages/{kind}` | Only when `GATEWAY_ALLOW_SEND=1`. `kind` is `image`, `video`, `audio`, `voice` or `document`; body `{to, url}` plus `caption`, `filename`, `mime_type` if given. The gateway fetches the URL. |
| `send_poll` | `POST {base}/sessions/{channel}/messages/poll` | Only when `GATEWAY_ALLOW_SEND=1`. Body `{to, question, options}` (2 to 12), plus `multiple` if given. |
| `react` | `PUT {base}/sessions/{channel}/messages/{message_id}/reaction` | Only when `GATEWAY_ALLOW_SEND=1`. Body `{emoji}`. |
| `unreact` | `DELETE {base}/sessions/{channel}/messages/{message_id}/reaction` | Only when `GATEWAY_ALLOW_SEND=1`. No body. |
| `edit_message` | `PATCH {base}/sessions/{channel}/messages/{message_id}` | Only when `GATEWAY_ALLOW_SEND=1`. Body `{text}`. Edit a text message this number sent less than 15 minutes ago. |
| `delete_message` | `DELETE {base}/sessions/{channel}/messages/{message_id}` | Only when `GATEWAY_ALLOW_SEND=1`. No body. Deletes for everyone a message this number sent, within 48 hours. A 200 with `status: "server_ack"` means WhatsApp's servers accepted the unsend. It does not confirm that the recipient's device received it. To check, add `message.status` to your receiver's `events` before you delete. If a `message.status` webhook then arrives with `status: "delivered"` and the delete's own `id` in its `ids`, the unsend reached a device. WhatsApp may not send that receipt, and it does not prove the message left their screen, so the recipient's view is the only sure check. Set the boolean `as_admin` to `true` to append `?as_admin=true` and request deletion of another member's group message. See the [sending guide](https://hellohop.app/docs/messages?utm_source=github&utm_medium=readme&utm_campaign=mcp-readme#delete-a-message-for-everyone) for the delete checks. |

### Console billing cancellation

Paid-channel deletion belongs in the console, where the person confirms the current channel name. Its cancellation request has an optional `expect_channel` string: omit it for existing behavior, send an empty string to expect no bound channel, or a nonempty string to expect an exact match. For a new immediate cancellation, `409 channel_changed` means the slot changed and nothing was canceled or removed: no Stripe call or cancellation intent was made. Refresh billing and confirm the current channel. Pending immediate retries keep their recorded target and ignore this field; period-end cancellation also ignores it. Billing is unavailable to public API keys, so this MCP server has no cancellation tool or input. This is a console contract, not a tool option.

### Capabilities

`channel_status` preserves the session's `capabilities` array, either directly or under `session` when `include_safety` is true. Values are `messages`, `groups`, `communities`, `contacts`, `lid_lookup` and `number_checks`. A fresh connected, logged-in number with a known linked identity reports the first five; `number_checks` also requires `number_checker_eligible` to be true. Unknown, unlinked, disconnected or stale observations return `[]`, never `null`. A complimentary number whose current grant does not cover it also reports `[]`. This is a feature snapshot; each operation still applies its current access checks and allowances. MCP send tools also require the explicit send configuration described below.

`stand_down` is an optional reporting object with `code` and `since`. `since` is the stand-down time in Unix epoch milliseconds. It survives Connect/reconnect and core restarts for 24 hours from `since`, then is omitted; reconnecting never renews that window. This reports an event and adds no linking or sending restriction.

`check_numbers` (always registered; it sends no message) starts a number check from 1 to 50 `numbers` (`POST {base}/sessions/{channel}/number-checks`, plus `refresh` if given), or reads one by `job_id` (`GET` the check, then a page of its rows with `offset`, `limit` and `status`). The check runs in the background on the channel's own connected number, spaced out, with a daily check allowance by number age, so a long list takes hours or days and it cannot be made faster. The checker is included with every paid number, and sandbox accounts can make 15 live number checks per day (Bangkok time) through the checker API. Full checker access requires at least one active non-sandbox channel, including one covered by a paid, complimentary, promotional or admin grant. A channel that is not eligible under the checker policy gets 403 `number_checker_requires_paid_number` or `number_checker_requires_non_sandbox_channel`. A paused check says why and resumes by itself (only `channel_down` waits for you; `account_suspended` must be resolved); a failed check reports its code and reason in `failure` (`check_failed` for an upstream failure). Read its reason before retrying. Rows carry `phone_e164`, `country`, `jid`, `lid`, `is_business` (present only when true), `verified_name`, `checked_at`, and `cached` with `age_seconds`. A check is a point-in-time answer and can be wrong or out of date; it does not promise delivery.

Not exposed, on purpose: group and community invite links (an agent could paste an open invite into a chat), media download (bytes, not JSON) and webhook configuration.

`get_group` returns the group's participant list, which is your own group data, so it enters the MCP client's context like any other tool result. Use it only with a client you trust with those member identities.

The conversation read forwards `limit` (1 to 500), `before` and `after`. Without `after`, pages remain newest first and `next_before` continues backward. A normal read supplies `next_after` at its newest returned message; pass it as `after` to poll strictly newer messages, oldest first. Every nonempty page supplies `next_after`, including the last one; an empty page omits it, so retain the previous cursor. Both cursors use the same opaque `(timestamp, id)` position. With both bounds, only `after < message < before` is returned; keep `before` fixed while advancing `after`. Equal or reversed bounds, malformed or repeated cursors return JSON 400 `invalid_request` with a docs link. Cursors follow stored timestamps, so late arrivals behind one need an overlapping read and deduplication by message ID. Reads use the stored log without asking WhatsApp. The other list tools take no paging parameters.

A chat is sent in the URL path without percent-encoding, because the API refuses any path containing `%`. A chat containing anything other than letters, digits and `@ . : _ + -` is refused before a request is made.

Every request sends `Authorization: Bearer <token>`. A successful response is returned as JSON text. An HTTP error is returned as a tool error with `status`, `code` and `error`, plus `retry_after` (and `ambiguous`, `id`) when the API sends them. Only the configured token is redacted: every exact occurrence, in keys and values of every string returned (success bodies included), becomes `[redacted]`. Any other secret an upstream echoes is not touched. Nothing is retried automatically, and a redirect is refused rather than followed.

## Environment

| Variable | Required | Meaning |
|---|---|---|
| `GATEWAY_API_URL` | no | Your API base. Defaults to `https://api.hellohop.app/v1`, the public API. Must be https (http is accepted only for localhost). |
| `GATEWAY_API_TOKEN` | yes | A channel key, or an account key for any number in the account. It is never logged. |
| `GATEWAY_CHANNEL_ID` | yes | The one number this server operates on, including when using an account key. |
| `GATEWAY_ALLOW_SEND` | no | Set to exactly `1` or `true` to enable the send tools (`send_text`, `send_media`, `send_poll`, `react`, `unreact`, `delete_message`, `edit_message`). Any other value, or unset, leaves them off. |

*Required before tool use, not installation: the server can start without a token or channel ID.*

An account key starts with `hh_acct_` and works in `GATEWAY_API_TOKEN` without any other change. `GATEWAY_CHANNEL_ID` still selects one owned number per server. Create the key in Account in the console; it is shown once. Rotate with Regenerate, then update this configuration. The key cannot manage billing, number slots, credentials, teams, grants or company terms.

The server starts without a token or channel ID so you can install first. Until both are set, every tool returns `not_configured` with a link to get a free sandbox token at https://hellohop.app?utm_source=github&utm_medium=readme&utm_campaign=mcp-readme, without making an API request. Set both variables and restart the agent. Malformed nonempty settings still fail at startup. The checker is included with every paid number, and sandbox accounts can make 15 live number checks per day (Bangkok time) through the checker API.

## Sending is off by default

Without `GATEWAY_ALLOW_SEND=1` no send tool is registered: a client cannot see them, a call to one is refused with `sending_disabled`, and the server never contacts a send endpoint. With it on, every call sends a real WhatsApp message from the linked number (a reaction, its removal, an edit and a delete included) and counts as one against the daily message allowance (sandbox channels).

The Install step above and each client section below show the line that turns it on. Read the two cautions below first.

### A send can succeed without saying so

A failed `send_text` carries `delivery: "unknown"` when the message may have been sent anyway: no response arrived, the API answered `ambiguous: true` (a 504 `send_unconfirmed`, with the `id` of the row it logged), or the answer was any other 502 or 504. Do not send it again. Check `read_messages` for that chat first. Sending it again is how the same message reaches a real person twice.

### Prompt injection: read and send together let strangers steer sends

`read_messages` puts text written by third parties, anyone who can message the number, into the model's context. With `GATEWAY_ALLOW_SEND=1` in the same server, that text can instruct the model to send messages, to anyone, with any content. This is not solved by trusting the client or the person using it: the instructions come from the messages being read.

Run reading and sending as two separate client configurations:

- a read-only entry, without `GATEWAY_ALLOW_SEND`, for anything that reads messages;
- a send entry, with `GATEWAY_ALLOW_SEND=1`, enabled only in a session that needs to send, with every `send_text` call approved by a person who reads its `to` and `text`.

The send entry still registers the read tools, so a session using it is exposed the moment it reads messages. Keep that session away from `read_messages` unless you trust everyone who can message the number.

## Claude Desktop

Add an entry to `mcpServers` in `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "hellohop-mcp": {
      "command": "npx",
      "args": ["-y", "hellohop-mcp"],
      "env": {
        "GATEWAY_API_TOKEN": "<YOUR_API_KEY>",
        "GATEWAY_CHANNEL_ID": "<YOUR_CHANNEL_ID>"
      }
    }
  }
}
```

**Enable sending (optional):** add `"GATEWAY_ALLOW_SEND": "1"` to `env`. It is off by default so that text in messages the agent reads cannot make it send from your number.

Restart Claude Desktop after editing the file.

## Claude Code

```sh
claude mcp add hellohop-mcp \
  -e "GATEWAY_API_TOKEN=<YOUR_API_KEY>" \
  -e "GATEWAY_CHANNEL_ID=<YOUR_CHANNEL_ID>" \
  -- npx -y hellohop-mcp
```

**Enable sending (optional):** add `-e GATEWAY_ALLOW_SEND=1` before `--`. If you already added the server, remove it and run the command again with the flag. It is off by default so that text in messages the agent reads cannot make it send from your number.

## Cline

In the Cline panel, click the **MCP Servers** icon, open the **Configure** tab and click **Configure MCP Servers**. The Cline CLI uses `~/.cline/data/settings/cline_mcp_settings.json`. Add this entry ([Cline docs](https://docs.cline.bot/mcp/configuring-mcp-servers)):

```json
{
  "mcpServers": {
    "hellohop": {
      "command": "npx",
      "args": ["-y", "hellohop-mcp"],
      "env": {
        "GATEWAY_API_TOKEN": "<YOUR_API_KEY>",
        "GATEWAY_CHANNEL_ID": "<YOUR_CHANNEL_ID>"
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

**Enable sending (optional):** add `"GATEWAY_ALLOW_SEND": "1"` to `env`. It is off by default so that text in messages the agent reads cannot make it send from your number.

## Cursor

Add the same entry to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "hellohop": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "hellohop-mcp"],
      "env": {
        "GATEWAY_API_TOKEN": "<YOUR_API_KEY>",
        "GATEWAY_CHANNEL_ID": "<YOUR_CHANNEL_ID>"
      }
    }
  }
}
```

**Enable sending (optional):** add `"GATEWAY_ALLOW_SEND": "1"` to `env`. It is off by default so that text in messages the agent reads cannot make it send from your number.

Every client on this page stores the key in its configuration file in plain text. Use the channel's own key, never an operator credential.

## Example requests

Once connected, ask your assistant in plain language. For example:

- "What is the status of my channel?" (calls `channel_status`)
- "Show the last 20 messages in my chat with 15551234567@s.whatsapp.net." (calls `read_messages`)
- "List the groups this number is in." (calls `list_groups`)

## License

MIT. Full documentation: https://hellohop.app/docs/mcp?utm_source=github&utm_medium=readme&utm_campaign=mcp-readme

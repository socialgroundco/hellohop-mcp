# Installing hellohop-mcp

Instructions for an AI assistant setting up this server for a user.

1. Check for Node.js 22 or later (`node -v`). If it is missing or older, ask the user to install it from https://nodejs.org and wait.
2. Ask the user to link their WhatsApp number in the console. Free sandbox: https://hellohop.app/?utm_source=github&utm_medium=readme&utm_campaign=mcp-readme. Sign in with email, press **Link your number** on the channel's row, then scan the QR code in WhatsApp or use the pairing code.
3. Ask the user for two values:
   - the channel ID, not their phone number: the ID printed under the channel's name on its row in the console, with a copy button beside it;
   - an API key: press **Create API key** right after the number connects (shown once), or later in that number's **Settings** (**Create API key** or **Replace key**).

   Do not print the API key or repeat it back. Do not show the settings file after you write it. If the user would rather not paste the key in chat, write the entry with the placeholder and ask them to replace it in the file.
4. Add this entry to the MCP settings file of the app you are running in. You are inside the client: write the entry yourself, even if the user named no client. README.md names the file or command for each client (Cline CLI: `~/.cline/data/settings/cline_mcp_settings.json`). Replace both placeholders, angle brackets included. If the file already has `mcpServers`, add `hellohop` inside it and keep the other entries. Do not start the server from a script of your own:

```json
{
  "mcpServers": {
    "hellohop": {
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

**Enable sending (optional):** add `"GATEWAY_ALLOW_SEND": "1"` to `env` only if the user asks to send messages. It is off by default so that text in messages the agent reads cannot make it send from your number.

`GATEWAY_API_URL` is optional; leave it out. `check_numbers` is always on and sends no message.

5. New MCP servers load when the client starts. Ask the user to restart it, then call `channel_status` through the client's own MCP tools. Do not call the tools before that.
   - A status answer: setup works.
   - `unauthorized`: the API key or the channel ID is wrong. A placeholder left in the key, or a phone number used as the channel ID, also gives this.
   - `not_configured`: the key or the channel ID is missing.
   - The server exits at startup naming `GATEWAY_CHANNEL_ID`: the placeholder is still there, or the value has a character other than letters, digits, `_` and `-`.

The server reads only the chats and messages the channel has seen since it was linked. Groups are read from WhatsApp when asked. `get_contact` needs a connected channel. Full details: README.md. HelloHop is not affiliated with or endorsed by WhatsApp or Meta.

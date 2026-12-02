# Changelog

## 0.4.2

- `delete_message`, `react` and `unreact` now carry `destructiveHint: true`. The `check_numbers` description is neutral: it no longer says the checker is included with every paid number.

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

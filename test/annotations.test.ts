// Every mutating tool must declare readOnlyHint:false, and the tools that change or
// remove a message already sent must also declare destructiveHint:true.

import { describe, expect, it } from "vitest";

import { CHECK_TOOLS, READ_TOOLS, SEND_TOOLS } from "../src/server.js";
import { baseConfig, connect, fakeFetch } from "./helpers.js";

// Fail-closed classification of every known tool: a registered tool not listed here fails the test.
const EXPECTED_DESTRUCTIVE: Record<string, boolean> = {
  channel_status: false,
  list_chats: false,
  read_messages: false,
  list_groups: false,
  get_group: false,
  get_community: false,
  list_community_subgroups: false,
  get_contact: false,
  lookup_lid: false,
  lookup_phone: false,
  recent_sends: false,
  send_text: false,
  send_media: false,
  send_poll: false,
  check_numbers: false,
  edit_message: true,
  delete_message: true,
  react: true,
  unreact: true,
};
const DESTRUCTIVE = Object.keys(EXPECTED_DESTRUCTIVE).filter((n) => EXPECTED_DESTRUCTIVE[n]);
const MUTATING_KNOWN = [
  "send_text",
  "send_media",
  "send_poll",
  "react",
  "unreact",
  "edit_message",
  "delete_message",
  "check_numbers",
];

describe("MCP tool annotations", () => {
  it("every mutating tool is readOnlyHint:false and destructive exactly for edit, delete, react and unreact", async () => {
    const { fetch } = fakeFetch();
    const client = await connect(baseConfig({ allowSend: true }), fetch);
    const tools = (await client.listTools()).tools;
    const mutating = tools.filter(
      (t) => !(READ_TOOLS as readonly string[]).includes(t.name),
    );
    // Positive control: the walk is not empty and covers every known mutating tool by name.
    expect(mutating.length).toBeGreaterThanOrEqual(MUTATING_KNOWN.length);
    expect(mutating.map((t) => t.name).sort()).toEqual(
      expect.arrayContaining([...MUTATING_KNOWN].sort()),
    );
    expect(
      [...SEND_TOOLS, ...CHECK_TOOLS].every((n) =>
        mutating.some((t) => t.name === n),
      ),
    ).toBe(true);
    for (const t of mutating) {
      expect(t.annotations?.readOnlyHint, `${t.name} readOnlyHint`).toBe(false);
      expect(t.annotations?.destructiveHint, `${t.name} destructiveHint`).toBe(
        DESTRUCTIVE.includes(t.name),
      );
    }
  });

  it("every registered tool is classified in the allow-list (fail closed)", async () => {
    const { fetch } = fakeFetch();
    const client = await connect(baseConfig({ allowSend: true }), fetch);
    const tools = (await client.listTools()).tools;
    // Positive control: the allow-list is the 19 known tools and the walk saw them all.
    expect(Object.keys(EXPECTED_DESTRUCTIVE).length).toBe(19);
    expect(DESTRUCTIVE.sort()).toEqual(["delete_message", "edit_message", "react", "unreact"]);
    for (const t of tools) {
      expect(t.name in EXPECTED_DESTRUCTIVE, `${t.name}: classify this tool in EXPECTED_DESTRUCTIVE`).toBe(true);
      expect(t.annotations?.destructiveHint, `${t.name} destructiveHint`).toBe(EXPECTED_DESTRUCTIVE[t.name]);
    }
    expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(EXPECTED_DESTRUCTIVE).sort());
  });

  it("read tools are read-only and non-destructive", async () => {
    const { fetch } = fakeFetch();
    const client = await connect(baseConfig(), fetch);
    const tools = (await client.listTools()).tools.filter((t) =>
      (READ_TOOLS as readonly string[]).includes(t.name),
    );
    expect(tools.length).toBe(READ_TOOLS.length);
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint, t.name).toBe(true);
      expect(t.annotations?.destructiveHint, t.name).toBe(false);
    }
  });
});

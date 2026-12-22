import { expect, it } from 'vitest';
import { baseConfig, connect, fakeFetch, objectOf } from './helpers.js';

const phone = '12025550123'; // Fictional NANP example from OpenAPI.
const lid = '123@lid';
const mapping = { pn: `${phone}@s.whatsapp.net`, lid };
const recent = {
  session: 'chan_1', limit: 2,
  sends: [{ id: 'MID', timestamp: '2026-01-01T00:00:00Z', to: lid, type: 'text', source: 'api', status: 'sent' }],
  failures_recorded: 'unconfirmed sends only; a send refused before it reached WhatsApp is not logged',
};
const cases = [
  { name: 'lookup_lid', args: { phone }, tail: `/lids/pn/${phone}`, body: mapping },
  { name: 'lookup_phone', args: { lid }, tail: `/lids/${lid}`, body: mapping },
  { name: 'recent_sends', args: { limit: 2 }, tail: '/recent-sends?limit=2', body: recent },
];

it.each(cases.map(({ name }) => name))('%s is read-only with sending disabled, and preserves the public response', async name => {
  const item = cases.find(item => item.name === name)!;
  const { fetch, calls } = fakeFetch({ body: item.body });
  const config = baseConfig();
  const client = await connect(config, fetch);
  try {
    const tool = (await client.listTools()).tools.find(tool => tool.name === name);
    expect(tool?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true });
    const result = await client.callTool({ name, arguments: item.args });
    expect(result.isError).toBeFalsy();
    expect(objectOf(result)).toEqual(item.body);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.url === `${config.apiUrl}/sessions/${config.channel}${item.tail}`).toBe(true);
    expect(calls[0]?.body).toBeUndefined();
    expect(calls[0]?.headers.get('authorization') === `Bearer ${config.token}`).toBe(true);
  } finally { await client.close(); }
});

it('preserves an unknown mapping and the default recent-sends query', async () => {
  const { fetch, calls } = fakeFetch({ body: {} }, { body: {} }, { body: { ...recent, limit: 50, sends: [] } });
  const client = await connect(baseConfig(), fetch);
  try {
    for (const { name, args } of cases.slice(0, 2)) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError).toBeFalsy();
      expect(objectOf(result)).toEqual({});
    }
    const result = await client.callTool({ name: 'recent_sends', arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(objectOf(result)).toEqual({ ...recent, limit: 50, sends: [] });
    expect(calls).toHaveLength(3);
    expect(new URL(calls[2]!.url).search).toBe('');
  } finally { await client.close(); }
});

it('accepts documented boundaries and rejects malformed inputs before making HTTP requests', async () => {
  const { fetch, calls } = fakeFetch({ body: {} });
  const client = await connect(baseConfig(), fetch);
  try {
    for (const [name, args] of [
      ['lookup_lid', { phone: `+${phone}` }],
      ['lookup_lid', { phone: '1'.repeat(6) }],
      ['lookup_lid', { phone: '1'.repeat(20) }],
      ['lookup_phone', { lid }],
      ['recent_sends', { limit: 1 }],
      ['recent_sends', { limit: 200 }],
    ] as const) {
      expect((await client.callTool({ name, arguments: args })).isError).toBeFalsy();
    }
    expect(calls).toHaveLength(6);
    expect(calls[0]?.url.endsWith(`/lids/pn/+${phone}`)).toBe(true);
    expect(calls[5]?.url.endsWith('?limit=200')).toBe(true);
    for (const [name, args] of [
      ['lookup_lid', { phone: '12345' }],
      ['lookup_lid', { phone: '1'.repeat(21) }],
      ['lookup_lid', { phone: '123456/extra' }],
      ['lookup_lid', { phone: '%2B123456' }],
      ['lookup_phone', { lid: '123' }],
      ['lookup_phone', { lid: '123@s.whatsapp.net' }],
      ['lookup_phone', { lid: '123@lid/extra' }],
      ['recent_sends', { limit: 0 }],
      ['recent_sends', { limit: 201 }],
      ['recent_sends', { limit: 1.5 }],
    ] as const) {
      expect((await client.callTool({ name, arguments: args })).isError, name).toBe(true);
    }
    expect(calls).toHaveLength(6);
  } finally { await client.close(); }
});

it.each([
  { status: 401, code: 'unauthorized', error: 'invalid bearer token' },
  { status: 403, code: 'account_forbidden', error: 'this account may not access that resource' },
])('passes through the server’s $status cross-account channel refusal on every new read', async refusal => {
  const { status, ...body } = refusal;
  for (const item of cases) {
    // The same tool first succeeds with the configured own channel, then
    // receives the real server refusal shape for a foreign configured id.
    const { fetch, calls } = fakeFetch({ body: item.body }, { status, body });
    const own = await connect(baseConfig(), fetch);
    const foreign = await connect(baseConfig({ channel: 'foreign-channel' }), fetch);
    try {
      const control = await own.callTool({ name: item.name, arguments: item.args });
      expect(control.isError).toBeFalsy();
      expect(objectOf(control)).toEqual(item.body);
      const result = await foreign.callTool({ name: item.name, arguments: item.args });
      expect(result.isError).toBe(true);
      expect(objectOf(result)).toEqual(refusal);
      expect(calls).toHaveLength(2);
      expect(new URL(calls[1]!.url).pathname.startsWith('/v1/sessions/foreign-channel/')).toBe(true);
    } finally { await own.close(); await foreign.close(); }
  }
});

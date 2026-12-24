import { createHandler } from './handler.ts';
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

function fixture() {
  let now = 0;
  const records: { id: string; time: number }[] = [];
  let sends = 0;
  let failure = false;
  const handler = createHandler({
    fingerprint: async email => { assertEquals(email, 'test@example.com'); return 'hash'; },
    quota: async (_hash, reserve) => {
      for (let i = records.length - 1; i >= 0; i--) if (records[i].time <= now - 12 * 3600000) records.splice(i, 1);
      let reservation = null;
      if (reserve && records.length < 3) { reservation = crypto.randomUUID(); records.push({ id: reservation, time: now }); }
      return { remaining: 3 - records.length, retryAt: records.length === 3 ? new Date(records[0].time + 12 * 3600000).toISOString() : null, reservation };
    },
    release: async id => { const i = records.findIndex(r => r.id === id); if (i >= 0) records.splice(i, 1); },
    send: async () => { sends++; return failure ? { message: 'Email provider unavailable' } : null; },
  });
  const call = (action = 'resend', email = ' TEST@EXAMPLE.COM ') => handler(new Request('https://example.com', { method: 'POST', body: JSON.stringify({ email, action }) }));
  return { call, sends: () => sends, advance: (ms: number) => { now += ms; }, fail: () => { failure = true; } };
}
Deno.test('only three resends are sent, including concurrent requests', async () => {
  const f = fixture();
  const responses = await Promise.all(Array.from({ length: 4 }, () => f.call()));
  assertEquals(responses.map(r => r.status), [200, 200, 200, 429]);
  assertEquals(f.sends(), 3);
});
Deno.test('status does not count initial signup or refreshes', async () => {
  const f = fixture();
  for (let i = 0; i < 5; i++) assertEquals((await (await f.call('status')).json()).remaining, 3);
  assertEquals(f.sends(), 0);
});
Deno.test('limit expires at twelve hours, not before', async () => {
  const f = fixture();
  for (let i = 0; i < 3; i++) await f.call();
  f.advance(12 * 3600000 - 1);
  assertEquals((await f.call()).status, 429);
  f.advance(1);
  assertEquals((await f.call()).status, 200);
});
Deno.test('failed deliveries release quota and invalid emails never send', async () => {
  const f = fixture(); f.fail();
  assertEquals((await f.call()).status, 400);
  assertEquals((await (await f.call('status')).json()).remaining, 3);
  assertEquals((await f.call('resend', '<invalid>')).status, 400);
  assertEquals(f.sends(), 1);
});

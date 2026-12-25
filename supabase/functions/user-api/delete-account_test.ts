import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { deleteVerifiedAccount } from './delete-account.ts';

Deno.test('deletes only the verified caller through Auth before reporting success', async () => {
  const ids: string[] = [];
  const response = await deleteVerifiedAccount({ id: 'verified-caller' }, '', async id => {
    ids.push(id);
    return { error: null };
  });
  assertEquals(ids, ['verified-caller']);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { message: 'Your account has been deleted successfully.' });
});

Deno.test('Auth failure never reports successful deletion', async () => {
  const response = await deleteVerifiedAccount({ id: 'caller' }, '', async () => ({ error: new Error('failed') }));
  assertEquals(response.status, 500);
  assertEquals('message' in await response.json(), false);
});

Deno.test('missing server key fails without deleting anything', async () => {
  const response = await deleteVerifiedAccount({ id: 'caller' }, '', null);
  assertEquals(response.status, 503);
});

Deno.test('shared demo account cannot be deleted even with editing enabled', async () => {
  let called = false;
  const response = await deleteVerifiedAccount({ id: 'demo', email: 'DEMO@example.com' }, 'demo@example.com', async () => {
    called = true;
    return { error: null };
  });
  assertEquals(response.status, 403);
  assertEquals(called, false);
});
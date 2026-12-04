import assert from 'node:assert/strict';
import test from 'node:test';
import type { S3Client } from '@aws-sdk/client-s3';
import { createD1Database, createR2Bucket } from '../src/server/cloudflare-storage.ts';

const accountId = '0123456789abcdef0123456789abcdef';
const databaseId = '11111111-2222-4333-8444-555555555555';
const d1 = { accountId, databaseId, apiToken: 'private-test-token' };
const r2 = { accountId, bucket: 'private-portraits', accessKeyId: 'test-key', secretAccessKey: 'private-test-secret' };
const photoKey = 'trainer-portraits/11111111-2222-4333-8444-555555555555/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp';
const result = (results: Record<string, unknown>[] = [], changes = 0) => ({ success: true, results, meta: { changes } });
const response = (results: ReturnType<typeof result>[]) => Response.json({ success: true, result: results });

test('D1 preserves bound types, first/all results, and write counts without caching', async () => {
  const requests: { url: string; options: RequestInit }[] = [];
  const db = createD1Database(d1, (async (url, options) => {
    requests.push({ url: String(url), options: options! });
    return response([result(requests.length === 1 ? [{ id: 'player' }] : [], requests.length === 3 ? 1 : 0)]);
  }) as typeof fetch);
  assert.deepEqual(await db.prepare('SELECT * FROM player WHERE id = ? AND score = ? AND age IS ?').bind('player', 0, null).first(), { id: 'player' });
  assert.deepEqual((await db.prepare('SELECT * FROM player').all()).results, []);
  assert.equal((await db.prepare('UPDATE player SET age = ?').bind(12).run()).meta.changes, 1);
  assert.equal(requests[0].url, `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`);
  assert.deepEqual(JSON.parse(String(requests[0].options.body)), {
    sql: 'SELECT * FROM player WHERE id = ? AND score = ? AND age IS ?', params: ['player', 0, null],
  });
  assert.equal(requests[0].options.cache, 'no-store');
  assert.equal(requests[0].options.redirect, 'error');
  assert.ok(requests[0].options.signal instanceof AbortSignal);
  assert.equal(new Headers(requests[0].options.headers).get('authorization'), 'Bearer private-test-token');
});

test('D1 sends ordered batches in one REST request and keeps absent first rows null', async () => {
  let calls = 0;
  const db = createD1Database(d1, (async (_url, options) => {
    calls++;
    const payload = JSON.parse(String(options?.body));
    if (payload.batch) {
      assert.deepEqual(payload, { batch: [{ sql: 'SELECT ?', params: [1] }, { sql: 'SELECT ?', params: [2] }] });
      return response([result([{ value: 1 }]), result([{ value: 2 }])]);
    }
    return response([result()]);
  }) as typeof fetch);
  const statement = db.prepare('SELECT ?');
  const batch = await db.batch([statement.bind(1), statement.bind(2)]);
  assert.deepEqual(batch.map((entry) => entry.results[0].value), [1, 2]);
  assert.equal(calls, 1);
  assert.equal(await db.prepare('SELECT no_rows').first(), null);
  assert.deepEqual(await db.batch([]), []);
  assert.equal(calls, 2);
});

test('D1 rejects malformed, partial and unsuccessful responses without exposing provider details', async () => {
  const badResponses = [
    { success: false, errors: [{ message: d1.apiToken }], result: [result()] },
    { success: true, result: [] },
    { success: true, result: [result(), result()] },
    { success: true, result: [{ ...result(), success: false }] },
    { success: true, result: [{ success: true, meta: { changes: 0 } }] },
    { success: true, result: [{ ...result(), results: [null] }] },
    { success: true, result: [{ ...result(), meta: { changes: -1 } }] },
  ];
  for (const payload of badResponses) {
    const db = createD1Database(d1, (async () => Response.json(payload)) as typeof fetch);
    await assert.rejects(db.prepare('SELECT 1').all(), /^Error: Private storage could not be reached\. Try again\.$/);
  }
  let calls = 0;
  const db = createD1Database(d1, (async () => { calls++; throw new Error(d1.apiToken); }) as typeof fetch);
  await assert.rejects(db.prepare('INSERT INTO player VALUES (?)').bind('player').run(), /Private storage/);
  assert.equal(calls, 1, 'An uncertain write must not be retried.');
});

test('D1 rejects foreign statements, invalid configuration, and unsupported bound values', async () => {
  const db = createD1Database(d1);
  assert.throws(() => createD1Database({ ...d1, accountId: '../../other-account' }), /not configured/);
  assert.throws(() => createD1Database({ ...d1, databaseId: 'https://attacker.invalid' }), /not configured/);
  assert.throws(() => createD1Database({ ...d1, apiToken: '' }), /not configured/);
  assert.throws(() => db.prepare('SELECT ?').bind(Number.NaN), /Unsupported database parameter/);
  await assert.rejects(db.batch([createD1Database(d1).prepare('SELECT 1')]), /prepared by this database/);
});

test('R2 stores only private WebP metadata, reads private bodies, and removes private objects', async () => {
  const commands: { constructor: { name: string }; input: Record<string, unknown> }[] = [];
  const client = { send: async (command: typeof commands[number]) => {
    commands.push(command);
    return { Body: { transformToWebStream: () => new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1, 2])); controller.close(); } }) } };
  } } as unknown as Pick<S3Client, 'send'>;
  const bucket = createR2Bucket(r2, client);
  await bucket.put(photoKey, new Uint8Array([1, 2]), { httpMetadata: { contentType: 'image/webp', cacheControl: 'public' } });
  assert.equal(commands[0].constructor.name, 'PutObjectCommand');
  assert.equal(commands[0].input.Bucket, r2.bucket);
  assert.equal(commands[0].input.Key, photoKey);
  assert.equal(commands[0].input.ContentType, 'image/webp');
  assert.equal(commands[0].input.CacheControl, 'private, no-store');
  const object = await bucket.get(photoKey);
  assert.deepEqual(new Uint8Array(await new Response(object!.body).arrayBuffer()), new Uint8Array([1, 2]));
  await bucket.delete(photoKey);
  assert.deepEqual(commands.map((command) => command.constructor.name), ['PutObjectCommand', 'GetObjectCommand', 'DeleteObjectCommand']);
});

test('R2 distinguishes a missing object from a provider failure and hides credential errors', async () => {
  let calls = 0;
  const client = { send: async () => { calls++; throw Object.assign(new Error(r2.secretAccessKey), { name: calls === 1 ? 'NoSuchKey' : 'AccessDenied' }); } } as unknown as Pick<S3Client, 'send'>;
  const bucket = createR2Bucket(r2, client);
  assert.equal(await bucket.get(photoKey), null);
  await assert.rejects(bucket.get(photoKey), /^Error: Private storage could not be reached\. Try again\.$/);
  assert.equal(calls, 2);
});

test('R2 rejects unsafe keys and invalid portraits before contacting storage', async () => {
  let calls = 0;
  const client = { send: async () => { calls++; } } as unknown as Pick<S3Client, 'send'>;
  const bucket = createR2Bucket(r2, client);
  for (const key of ['../other', 'public/player.webp', photoKey + '?public=true']) {
    await assert.rejects(bucket.get(key), /Invalid private portrait key/);
    await assert.rejects(bucket.delete(key), /Invalid private portrait key/);
  }
  await assert.rejects(bucket.put(photoKey, new Uint8Array()), /Invalid private portrait/);
  await assert.rejects(bucket.put(photoKey, new Uint8Array(4 * 1024 * 1024 + 1)), /Invalid private portrait/);
  await assert.rejects(bucket.put(photoKey, new Uint8Array([1]), { httpMetadata: { contentType: 'text/html' } }), /Invalid private portrait/);
  assert.throws(() => createR2Bucket({ ...r2, accountId: 'other.invalid' }, client), /not configured/);
  assert.equal(calls, 0);
});

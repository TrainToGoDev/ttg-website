import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

type Query = { sql: string; params: (string | number | null)[] };
type QueryResult = { success: true; results: Record<string, unknown>[]; meta: { changes: number } };
type D1Config = { accountId: string; databaseId: string; apiToken: string };
type R2Config = { accountId: string; bucket: string; accessKeyId: string; secretAccessKey: string };
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const databaseIdPattern = new RegExp(`^${uuid}$`, 'i');
const portraitKeyPattern = new RegExp(`^trainer-portraits/${uuid}/${uuid}\\.webp$`, 'i');
const accountIdPattern = /^[a-f0-9]{32}$/i;
const unavailable = () => new Error('Private storage could not be reached. Try again.');

export function createD1Database(config: D1Config, fetchImpl: typeof fetch = fetch) {
  if (!accountIdPattern.test(config.accountId) || !databaseIdPattern.test(config.databaseId) || !config.apiToken?.trim()) {
    throw new Error('Private player storage is not configured.');
  }
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/d1/database/${config.databaseId}/query`;
  const queries = new WeakMap<object, Query>();
  async function execute(payload: Query | { batch: Query[] }, expected: number): Promise<QueryResult[]> {
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.apiToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
      });
      const body = await response.json();
      if (!response.ok || body?.success !== true || !Array.isArray(body.result) || body.result.length !== expected ||
        body.result.some((result: QueryResult) => result?.success !== true || !Array.isArray(result.results) ||
          result.results.some((row) => !row || typeof row !== 'object' || Array.isArray(row)) ||
          !Number.isSafeInteger(result.meta?.changes) || result.meta.changes < 0)) throw unavailable();
      return body.result;
    } catch { throw unavailable(); }
  }
  function statement(sql: string, params: Query['params'] = []) {
    const query = { sql, params };
    const prepared = {
      bind(...values: Query['params']) {
        if (values.some((value) => value !== null && typeof value !== 'string' &&
          !(typeof value === 'number' && Number.isFinite(value)))) throw new Error('Unsupported database parameter.');
        return statement(sql, values);
      },
      async first() { return (await execute(query, 1))[0].results[0] ?? null; },
      async all() { return (await execute(query, 1))[0]; },
      async run() { return (await execute(query, 1))[0]; },
    };
    queries.set(prepared, query);
    return prepared;
  }
  return {
    prepare(sql: string) { return statement(sql); },
    async batch(statements: object[]) {
      if (!statements.length) return [];
      const batch = statements.map((prepared) => {
        const query = queries.get(prepared);
        if (!query) throw new Error('Use statements prepared by this database.');
        return query;
      });
      return execute({ batch }, statements.length);
    },
  };
}

export function createR2Bucket(config: R2Config, sdkClient?: Pick<S3Client, 'send'>) {
  if (!accountIdPattern.test(config.accountId) || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(config.bucket) ||
    !config.accessKeyId?.trim() || !config.secretAccessKey?.trim()) throw new Error('Private photo storage is not configured.');
  const client = sdkClient ?? new S3Client({
    region: 'auto', endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`, maxAttempts: 1,
    requestHandler: { connectionTimeout: 5000, requestTimeout: 15000, throwOnRequestTimeout: true },
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  function key(value: string) {
    if (!portraitKeyPattern.test(value)) throw new Error('Invalid private portrait key.');
    return { Bucket: config.bucket, Key: value };
  }
  return {
    async put(value: string, bytes: Uint8Array, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }) {
      const target = key(value);
      if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 4 * 1024 * 1024 ||
        (options?.httpMetadata?.contentType && options.httpMetadata.contentType !== 'image/webp')) throw new Error('Invalid private portrait.');
      try {
        await client.send(new PutObjectCommand({ ...target, Body: bytes, ContentType: 'image/webp', CacheControl: 'private, no-store' }));
      } catch { throw unavailable(); }
    },
    async get(value: string) {
      const target = key(value);
      try {
        const object = await client.send(new GetObjectCommand(target));
        if (!object.Body) throw unavailable();
        return { body: object.Body.transformToWebStream() };
      } catch (error) {
        if ((error as { name?: string }).name === 'NoSuchKey') return null;
        throw unavailable();
      }
    },
    async delete(value: string) {
      const target = key(value);
      try { await client.send(new DeleteObjectCommand(target)); }
      catch { throw unavailable(); }
    },
  };
}

import { prepareWebp } from './portrait.js';
import { RequestError, authenticatedUser, json, privateHeaders } from './private-request.js';
import { demoBaselineKey, demoProfileIdFromKey, demoRosterPrefix, editRosterSession, listRosterSessions, loadRosterSession, loadTraining, nextTrainingGoal, recordRosterSession, recordTraining } from './training.js';

const rosterPath = '/api/trainer/players';
const sessionsPath = '/api/trainer/sessions';
const playerPath = /^\/api\/trainer\/players\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(\/(?:photo|training))?$/;
const maxJsonBytes = 8192;
function identity(request, env) {
  const { id, email } = authenticatedUser(request);
  const canRecordConsent = email === env.TTG_OWNER_EMAIL?.trim().toLowerCase();
  const allowed = (env.TTG_TRAINER_EMAILS ?? '').toLowerCase().split(',').map((item) => item.trim());
  if (!canRecordConsent && !allowed.includes(email)) throw new RequestError(403, 'Trainer access is required.');
  return { id, canRecordConsent };
}

async function readJson(request, fields, maxBytes = maxJsonBytes) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Send an application/json request.');
  }
  if (Number(request.headers.get('content-length')) > maxBytes) throw new RequestError(413, 'The player details are too large.');
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'Enter the player details.');
  let length = 0;
  let text = '';
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new RequestError(413, 'The player details are too large.');
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }

  let body;
  try { body = JSON.parse(text + decoder.decode()); }
  catch { throw new RequestError(400, 'Send valid player details.'); }
  const keys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : [];
  if (!keys.length || keys.some((key) => !fields.includes(key))) throw new RequestError(400, 'Send only supported player fields.');
  return body;
}

function displayName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 80) throw new RequestError(400, 'Enter a player name up to 80 characters.');
  return name;
}

function age(value) {
  if (!Number.isInteger(value) || value < 1 || value > 120) {
    throw new RequestError(400, 'Enter a whole age from 1 to 120.');
  }
  return value;
}

function parentEmail(value) {
  if (value === null) return null;
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
    throw new RequestError(400, 'Enter the parent’s ChatGPT sign-in email or leave it blank.');
  }
  return email;
}

function scoringBand(playerAge) {
  if (playerAge <= 10) return '8-10';
  return playerAge <= 13 ? '11-13' : '14+';
}

function photoVersion(key) {
  return key.split('/').at(-1).slice(0, -5);
}

function publicPlayer(row) {
  const demoProfileId = demoProfileIdFromKey(row.request_key);
  return {
    id: row.id,
    displayName: row.display_name,
    age: row.age,
    ...(demoProfileId ? { demoProfileId } : {}),
    ...(row.parent_email ? { parentEmail: row.parent_email } : {}),
    mediaConsent: row.media_consent === 1,
    photoUrl: row.media_consent === 1 && row.photo_key ? `${rosterPath}/${row.id}/photo?v=${photoVersion(row.photo_key)}` : null,
  };
}

async function getPlayer(db, trainerId, playerId) {
  const row = await db.prepare('SELECT * FROM trainer_players WHERE trainer_id = ? AND id = ?').bind(trainerId, playerId).first();
  if (!row) throw new RequestError(404, 'Player unavailable.');
  return row;
}

async function hashRequest(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function createPlayer(request, db, trainerId) {
  const key = request.headers.get('Idempotency-Key');
  if (!key || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new RequestError(400, 'A valid request key is required to add a player.');
  const body = await readJson(request, ['displayName', 'age']);
  const name = displayName(body.displayName);
  const playerAge = age(body.age);
  const band = scoringBand(playerAge);
  const requestHash = await hashRequest([name, playerAge, band]);
  await db.prepare(`INSERT INTO trainer_players (id, trainer_id, request_key, request_hash, display_name, age, age_band)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (trainer_id, request_key) DO NOTHING`)
    .bind(crypto.randomUUID(), trainerId, key, requestHash, name, playerAge, band).run();
  const saved = await db.prepare('SELECT * FROM trainer_players WHERE trainer_id = ? AND request_key = ?').bind(trainerId, key).first();
  if (saved.request_hash !== requestHash) throw new RequestError(409, 'This request already added a player with different details.');
  return json({ player: publicPlayer(saved) }, 201);
}

async function loadRoster(db, actor, trainingCatalog) {
  const { results } = await db.prepare(`SELECT player.*, (
    SELECT state_json FROM trainer_training WHERE player_id = player.id ORDER BY revision DESC LIMIT 1
  ) AS training_state FROM trainer_players AS player
  WHERE player.trainer_id = ? ORDER BY player.display_name COLLATE NOCASE, player.id`).bind(actor.id).all();
  const players = results.map((row) => ({
    ...publicPlayer(row),
    nextGoal: nextTrainingGoal(trainingCatalog, row.training_state ? JSON.parse(row.training_state) : undefined),
  }));
  return { players, canRecordConsent: actor.canRecordConsent };
}

async function saveDemoRoster(db, trainerId, demoPlayers) {
  const players = JSON.stringify(demoPlayers.map(({ id, displayName, age, highestSteps }) => ({
    id: crypto.randomUUID(),
    key: demoRosterPrefix + id,
    displayName,
    age,
    ageBand: scoringBand(age),
    state: { steps: highestSteps, approvals: {} },
  })));
  const hash = await hashRequest(demoPlayers);
  // Only an empty roster can take the copies. The same transaction seeds progress for the inserted IDs.
  await db.batch([
    db.prepare(`INSERT INTO trainer_players (id, trainer_id, request_key, request_hash, display_name, age, age_band)
      SELECT value ->> '$.id', ?, value ->> '$.key', ?, value ->> '$.displayName', value ->> '$.age', value ->> '$.ageBand'
      FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM trainer_players WHERE trainer_id = ?)`)
      .bind(trainerId, hash, players, trainerId),
    db.prepare(`INSERT INTO trainer_training
      (player_id, revision, request_key, request_hash, state_json, session_date, session_note, session_steps_json)
      SELECT player.id, 1, ?, ?, entry.value -> '$.state', NULL, '', '{}'
      FROM json_each(?) AS entry
      JOIN trainer_players AS player ON player.id = entry.value ->> '$.id'
        AND player.trainer_id = ? AND player.request_key = entry.value ->> '$.key'
      WHERE (entry.value -> '$.state.steps') <> '{}'`).bind(demoBaselineKey, hash, players, trainerId),
  ]);
}

async function removePhoto(bucket, key) {
  if (!key) return;
  try { await bucket.delete(key); }
  catch { console.error('TTG could not clean up a private portrait object.'); }
}

async function updatePlayer(request, env, actor, playerId) {
  const body = await readJson(request, ['displayName', 'age', 'mediaConsent', 'parentEmail']);
  const assignments = [];
  const values = [];
  if (Object.hasOwn(body, 'displayName')) { assignments.push('display_name = ?'); values.push(displayName(body.displayName)); }
  if (Object.hasOwn(body, 'age')) {
    const playerAge = body.age === null ? null : age(body.age);
    assignments.push('age = ?');
    values.push(playerAge);
    if (playerAge !== null) {
      assignments.push('age_band = ?');
      values.push(scoringBand(playerAge));
    }
  }
  if (Object.hasOwn(body, 'mediaConsent')) {
    if (!actor.canRecordConsent) throw new RequestError(403, 'Only the site owner can record media consent.');
    if (typeof body.mediaConsent !== 'boolean') throw new RequestError(400, 'Choose whether media consent is recorded.');
    assignments.push('media_consent = ?', 'consent_revision = consent_revision + 1');
    values.push(body.mediaConsent ? 1 : 0);
  }
  if (Object.hasOwn(body, 'parentEmail')) {
    assignments.push('parent_email = ?');
    values.push(parentEmail(body.parentEmail));
  }

  const previous = body.mediaConsent === false ? await getPlayer(env.DB, actor.id, playerId) : null;
  if (previous) assignments.push('photo_key = NULL');
  const updated = await env.DB.prepare(`UPDATE trainer_players SET ${assignments.join(', ')}
    WHERE trainer_id = ? AND id = ? ${previous ? 'AND photo_key IS ?' : ''} RETURNING *`)
    .bind(...values, actor.id, playerId, ...(previous ? [previous.photo_key] : [])).first();
  if (!updated) throw new RequestError(previous ? 409 : 404, previous ? 'The photo changed. Try saving consent again.' : 'Player unavailable.');
  await removePhoto(env.BUCKET, previous?.photo_key);
  return json({ player: publicPlayer(updated) });
}

async function playerPhoto(request, url, env, actor, playerId) {
  const previous = await getPlayer(env.DB, actor.id, playerId);
  if (request.method === 'GET') {
    const version = url.searchParams.get('v');
    if (previous.media_consent !== 1 || !previous.photo_key || (version !== null && version !== photoVersion(previous.photo_key))) {
      throw new RequestError(404, 'Photo unavailable.');
    }
    if (!env.BUCKET) throw new RequestError(503, 'Private photo storage is unavailable.');
    const object = await env.BUCKET.get(previous.photo_key);
    if (!object) throw new RequestError(404, 'Photo unavailable.');
    return new Response(object.body, { headers: { ...privateHeaders, 'Content-Type': 'image/webp' } });
  }

  if (previous.media_consent !== 1) throw new RequestError(403, 'Record parent or guardian consent before uploading a photo.');
  if (!env.BUCKET) throw new RequestError(503, 'Private photo storage is unavailable.');
  let bytes;
  try { bytes = await prepareWebp(request); }
  catch (error) {
    if ([400, 413, 415].includes(error?.status)) throw new RequestError(error.status, error.message);
    throw error;
  }
  const key = `trainer-portraits/${playerId}/${crypto.randomUUID()}.webp`;
  await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'image/webp', cacheControl: 'private, no-store' } });
  // If the database reports an ambiguous write failure, preserve the object in case the pointer committed.
  const updated = await env.DB.prepare(`UPDATE trainer_players SET photo_key = ? WHERE trainer_id = ? AND id = ?
    AND media_consent = 1 AND consent_revision = ? AND photo_key IS ? RETURNING *`)
    .bind(key, actor.id, playerId, previous.consent_revision, previous.photo_key).first();
  if (!updated) {
    await removePhoto(env.BUCKET, key);
    throw new RequestError(409, 'The photo or consent changed. Review the profile and try again.');
  }
  await removePhoto(env.BUCKET, previous.photo_key);
  return json({ player: publicPlayer(updated) });
}

function trainingRequestKey(request) {
  const key = request.headers.get('Idempotency-Key');
  if (!key || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new RequestError(400, 'A valid request key is required to save training.');
  return key;
}

export async function handleTrainerApi(request, env, trainingCatalog) {
  try {
    const actor = identity(request, env);
    const url = new URL(request.url);
    if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('origin') !== url.origin) throw new RequestError(403, 'Send this request from the TTG site.');
    const isRoster = url.pathname === rosterPath;
    const isDemoRoster = url.pathname === rosterPath + '/demo-roster';
    const isSessions = url.pathname === sessionsPath;
    const sessionId = url.pathname.startsWith(sessionsPath + '/') ? url.pathname.slice(sessionsPath.length + 1) : null;
    const match = playerPath.exec(url.pathname);
    if (!isRoster && !isDemoRoster && !isSessions && !sessionId && !match) throw new RequestError(404, 'Player unavailable.');
    if (!env.DB) throw new RequestError(503, 'Private player storage is unavailable.');
    if (isSessions && request.method === 'GET') {
      return json(await listRosterSessions(env.DB, actor.id, url.searchParams.get('before')));
    }
    if (sessionId && request.method === 'GET') return json(await loadRosterSession(env.DB, actor.id, sessionId, trainingCatalog.drills));
    if (sessionId && request.method === 'PATCH') {
      const key = trainingRequestKey(request);
      const body = await readJson(request, ['version', 'date', 'drillIds', 'players'], 256 * 1024);
      const saved = await editRosterSession(env.DB, actor.id, sessionId, body, key, await hashRequest(body), trainingCatalog);
      return json({ saved });
    }
    if (isSessions && request.method === 'POST') {
      const key = trainingRequestKey(request);
      const body = await readJson(request, ['type', 'date', 'drillIds', 'players'], 256 * 1024);
      await recordRosterSession(env.DB, actor.id, body, key, await hashRequest(body), trainingCatalog);
      return json({ saved: body.players.length }, 201);
    }
    if (isRoster && request.method === 'HEAD') return new Response(null, { status: 204, headers: privateHeaders });
    if (isDemoRoster && request.method === 'POST') {
      await saveDemoRoster(env.DB, actor.id, trainingCatalog.demoPlayers);
      return json(await loadRoster(env.DB, actor, trainingCatalog));
    }
    if (isRoster && request.method === 'GET') return json(await loadRoster(env.DB, actor, trainingCatalog));
    if (isRoster && request.method === 'POST') return await createPlayer(request, env.DB, actor.id);
    if (match?.[2] === '/photo' && ['GET', 'PUT'].includes(request.method)) return await playerPhoto(request, url, env, actor, match[1]);
    if (match?.[2] === '/training' && ['GET', 'POST'].includes(request.method)) {
      const playerId = match[1];
      const { age_band: ageBand } = await getPlayer(env.DB, actor.id, playerId);
      if (request.method === 'GET') {
        return json({ ...await loadTraining(env.DB, playerId, url.searchParams.get('before'), trainingCatalog.drills), ageBand });
      }
      const key = trainingRequestKey(request);
      const body = await readJson(request, ['action', 'revision', 'date', 'note', 'steps', 'category', 'tier']);
      await recordTraining(env.DB, playerId, body, key, await hashRequest(body), trainingCatalog);
      return json({ ...await loadTraining(env.DB, playerId, null, trainingCatalog.drills), ageBand }, body.action === 'session' ? 201 : 200);
    }
    if (match && !match[2] && request.method === 'PATCH') return await updatePlayer(request, env, actor, match[1]);
    throw new RequestError(405, 'Method not allowed.');
  } catch (error) {
    if (error instanceof RequestError) return json({ error: { message: error.message } }, error.status);
    return json({ error: { message: 'The player request could not be completed. Try again.' } }, 500);
  }
}

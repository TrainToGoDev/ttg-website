import { RequestError, authenticatedUser, json } from './private-request.js';
import { demoProfileIdFromKey, loadTraining } from './training.js';

const rosterPath = '/api/family/players';
const trainingPath = /^\/api\/family\/players\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/training$/;

function sharedPlayer(row) {
  return { id: row.id, displayName: row.display_name, age: row.age };
}

async function linkedPlayer(db, email, playerId) {
  const row = await db.prepare('SELECT id, display_name, age, age_band, request_key FROM trainer_players WHERE id = ? AND parent_email = ?')
    .bind(playerId, email).first();
  if (!row) throw new RequestError(404, 'Player unavailable.');
  const demoProfileId = demoProfileIdFromKey(row.request_key);
  return { ...sharedPlayer(row), ...(demoProfileId ? { demoProfileId } : {}), ageBand: row.age_band };
}

export async function handleFamilyApi(request, env, trainingCatalog) {
  try {
    const { email } = authenticatedUser(request);
    if (request.method !== 'GET') throw new RequestError(405, 'Parent access is read-only.');
    const url = new URL(request.url);
    if (!env.DB) throw new RequestError(503, 'Private player storage is unavailable.');
    if (url.pathname === rosterPath) {
      const { results } = await env.DB.prepare(`SELECT id, display_name, age FROM trainer_players
        WHERE parent_email = ? ORDER BY display_name COLLATE NOCASE, id`).bind(email).all();
      return json({ players: results.map(sharedPlayer) });
    }
    const match = trainingPath.exec(url.pathname);
    if (!match) throw new RequestError(404, 'Player unavailable.');
    const playerId = match[1];
    await linkedPlayer(env.DB, email, playerId);
    const training = await loadTraining(env.DB, playerId, url.searchParams.get('before'), trainingCatalog.drills);
    // Recheck the link after loading records so a concurrent removal takes effect before responding.
    const { ageBand, ...player } = await linkedPlayer(env.DB, email, playerId);
    const sessions = training.sessions.map(({ revision, date, steps, type, practiced, counts }) => ({
      revision, date, steps, ...(type ? { type, practiced } : {}), ...(counts ? { counts } : {}),
    }));
    return json({ ...training, player, sessions, ageBand });
  } catch (error) {
    if (error instanceof RequestError) return json({ error: { message: error.message } }, error.status);
    return json({ error: { message: 'The parent request could not be completed. Try again.' } }, 500);
  }
}

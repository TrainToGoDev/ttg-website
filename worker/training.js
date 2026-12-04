import { RequestError } from './private-request.js';
import { normalizeMilestoneSteps, reachedMilestone } from './milestones.js';

const pageSize = 20;
const rosterSessionPrefix = 'roster-session:';
export const demoRosterPrefix = 'demo-roster:';
export const demoBaselineKey = demoRosterPrefix + 'baseline';
const validHistoryId = (value) => typeof value === 'string' && /^[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value));
const conflict = () => new RequestError(409, 'Training progress changed. Reload it before saving again.');

export function demoProfileIdFromKey(key) {
  return key.startsWith(demoRosterPrefix) ? key.slice(demoRosterPrefix.length) : undefined;
}

export function nextTrainingGoal({ drills, tiers }, { steps = {}, approvals = {} } = {}) {
  steps = normalizeMilestoneSteps(steps, drills);
  let nextDrill;
  let highestStep = -1;
  for (const category of new Set(drills.map((drill) => drill.category))) {
    const tier = tiers.find((level) => !approvals[`${category}:${level}`]);
    if (!tier) continue;
    const remaining = drills.filter((drill) => drill.category === category && drill.tier === tier && steps[drill.id] !== 5);
    if (!remaining.length) return { kind: 'approval', category, tier };
    for (const drill of remaining) {
      const step = steps[drill.id] ?? 0;
      if (step > highestStep) {
        nextDrill = drill.id;
        highestStep = step;
      }
    }
  }
  return nextDrill ? { kind: 'drill', drillId: nextDrill } : { kind: 'complete' };
}

function latestProgressQuery(db, playerId) {
  return db.prepare('SELECT revision, state_json FROM trainer_training WHERE player_id = ? ORDER BY revision DESC LIMIT 1')
    .bind(playerId);
}

function progressFromRow(row, drills) {
  if (!row) return { revision: 0, steps: {}, approvals: {} };
  const { steps, approvals } = JSON.parse(row.state_json);
  return { revision: row.revision, steps: normalizeMilestoneSteps(steps, drills), approvals };
}

async function currentProgress(db, playerId, drills) {
  return progressFromRow(await latestProgressQuery(db, playerId).first(), drills);
}

export async function loadTraining(db, playerId, before, drills) {
  if (before !== null && !validHistoryId(before)) throw new RequestError(400, 'Choose a valid session history page.');
  const through = before === null ? Number.MAX_SAFE_INTEGER : Number(before) - 1;
  const [latest, { results }] = await db.batch([
    latestProgressQuery(db, playerId),
    db.prepare(`SELECT revision, session_date, session_note, session_steps_json
      FROM trainer_training WHERE player_id = ? AND session_date IS NOT NULL AND revision <= ?
      ORDER BY revision DESC LIMIT ?`).bind(playerId, through, pageSize + 1),
  ]);
  const current = progressFromRow(latest.results[0], drills);
  const sessions = results.slice(0, pageSize).map((row) => {
    const { type, practiced, steps, counts } = sessionDetails(row, drills);
    return {
      revision: row.revision,
      date: row.session_date,
      note: row.session_note,
      steps,
      ...(type ? { type, practiced } : {}),
      ...(counts ? { counts } : {}),
    };
  });
  return { ...current, sessions, nextBefore: results.length > pageSize ? sessions.at(-1).revision : null };
}

function sessionDetails(row, drills) {
  const details = JSON.parse(row.session_steps_json);
  const session = details.type ? details : { steps: details, practiced: [] };
  return { ...session, steps: normalizeMilestoneSteps(session.steps, drills) };
}

function applySessionSteps(current, results, keepBest) {
  for (const [id, step] of Object.entries(results)) {
    if (keepBest && step <= (current[id] ?? 0)) continue;
    if (step === 0) delete current[id];
    else current[id] = step;
  }
}

function sessionDate(value) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', dateStyle: 'short' }).format(new Date());
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || value > today || value < '0001-01-01') {
    throw new RequestError(400, 'Enter a valid session date on or before today.');
  }
  return value;
}

function sessionSteps(value, drills) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, 'Send drill changes as milestones.');
  for (const [id, step] of Object.entries(value)) {
    if (!drills.some((drill) => drill.id === id) || !Number.isInteger(step) || step < 0 || step > 5) {
      throw new RequestError(400, 'Choose a valid drill milestone from Not started through Goal.');
    }
  }
  return normalizeMilestoneSteps(value, drills);
}

function reachedGoal(drills, steps, category, tier) {
  const required = drills.filter((drill) => drill.category === category && drill.tier === tier);
  return required.length > 0 && required.every(({ id }) => steps[id] === 5);
}

function removeInvalidApprovals(approvals, steps, { drills, retiredDrills = [], tiers }) {
  const categories = new Set(drills.map(({ category }) => category));
  for (const category of categories) {
    let valid = true;
    for (const tier of tiers) {
      const key = `${category}:${tier}`;
      valid = valid && Boolean(approvals[key]) &&
        (reachedGoal(drills, steps, category, tier) || reachedGoal(retiredDrills, steps, category, tier));
      if (!valid) delete approvals[key];
    }
  }
}

export async function recordTraining(db, playerId, body, key, hash, catalog) {
  const { action, revision } = body;
  const session = action === 'session';
  const fields = session ? ['date', 'note', 'steps'] : ['category', 'tier'];
  if ((!session && action !== 'approval') || !Number.isSafeInteger(revision) || revision < 0 ||
    Object.keys(body).some((field) => field !== 'action' && field !== 'revision' && !fields.includes(field))) {
    throw new RequestError(400, 'Send a valid session or category approval.');
  }

  const previousRequest = () => db.prepare('SELECT request_hash FROM trainer_training WHERE player_id = ? AND request_key = ?')
    .bind(playerId, key).first();
  const checkRetry = (previous) => {
    if (previous.request_hash !== hash) throw new RequestError(409, 'This request key already saved different training details.');
  };
  const prior = await previousRequest();
  if (prior) return checkRetry(prior);
  const current = await currentProgress(db, playerId, catalog.drills);
  if (current.revision !== revision) {
    const retry = await previousRequest();
    if (retry) return checkRetry(retry);
    throw conflict();
  }
  const { steps, approvals } = current;
  let date = null;
  let note = '';
  let changes = {};

  if (session) {
    date = sessionDate(body.date);
    if (typeof body.note !== 'string' || body.note.length > 1000) throw new RequestError(400, 'Enter a session note up to 1,000 characters.');
    note = body.note.trim();
    changes = sessionSteps(body.steps, catalog.drills);
    applySessionSteps(steps, changes, false);
    removeInvalidApprovals(approvals, steps, catalog);
  } else {
    const { category, tier } = body;
    const tierIndex = catalog.tiers.indexOf(tier);
    if (tierIndex < 0 || !catalog.drills.some((drill) => drill.category === category)) {
      throw new RequestError(400, 'Choose a valid category and tier.');
    }
    const approvalKey = `${category}:${tier}`;
    if (approvals[approvalKey]) return;
    const previousApproved = catalog.tiers.slice(0, tierIndex).every((previous) => approvals[`${category}:${previous}`]);
    if (!previousApproved || !reachedGoal(catalog.drills, steps, category, tier)) {
      throw new RequestError(409, 'Approve earlier tiers and reach Goal on every drill in this tier first.');
    }
    approvals[approvalKey] = new Date().toISOString();
  }

  // One statement commits the session and its progression together. A competing writer can only win once.
  const inserted = await db.prepare(`INSERT INTO trainer_training
    (player_id, revision, request_key, request_hash, state_json, session_date, session_note, session_steps_json)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM trainer_training WHERE player_id = ? AND revision > ?)
    ON CONFLICT (player_id, request_key) DO NOTHING RETURNING revision`)
    .bind(playerId, revision + 1, key, hash, JSON.stringify({ steps, approvals }), date, note, JSON.stringify(changes), playerId, revision).first();
  if (!inserted) {
    const retry = await previousRequest();
    if (retry) return checkRetry(retry);
    throw conflict();
  }
}

function sessionCounts(value, drillIds, drills) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, 'Send drill counts by section.');
  }
  const counts = {};
  for (const [id, sections] of Object.entries(value)) {
    const drill = drills.find((item) => item.id === id);
    if (!drill || !drillIds.includes(id)) throw new RequestError(400, 'Enter results only for the selected drills.');
    const sectionCount = drill.benchmark?.sections.length || 1;
    const max = drill.benchmark?.maxMakes ?? Number.MAX_SAFE_INTEGER;
    if (!Array.isArray(sections) || sections.length !== sectionCount ||
      sections.some((count) => count !== null && (!Number.isSafeInteger(count) || count < 0 || count > max))) {
      throw new RequestError(400, 'Enter a valid whole count within the drill’s limits for each section.');
    }
    if (sections.some((count) => count !== null)) counts[id] = sections;
  }
  return counts;
}

function stepsFromCounts(details, ageBand, drills) {
  if (!details.counts) return details;
  const steps = { ...details.steps };
  for (const [id, sections] of Object.entries(details.counts)) {
    delete steps[id];
    if (sections.includes(null)) continue;
    const score = Math.min(...sections);
    const drill = drills.find((item) => item.id === id);
    steps[id] = reachedMilestone(drill, ageBand, score);
  }
  return { ...details, steps };
}

function sessionParticipants({ date, drillIds, players }, type, catalog) {
  if (!Array.isArray(players) || (type === 'individual' ? players.length !== 1 : type !== 'group' || players.length < 2)) {
    throw new RequestError(400, 'Choose one player for an individual session or at least two for a group session.');
  }
  if (!Array.isArray(drillIds) || (type === 'group' && !drillIds.length) || new Set(drillIds).size !== drillIds.length ||
    drillIds.some((id) => !catalog.drills.some((drill) => drill.id === id))) {
    throw new RequestError(400, 'Choose at least one valid drill.');
  }
  sessionDate(date);
  const participants = new Map();
  for (const player of players) {
    if (!player || typeof player.id !== 'string' || player.id.length !== 36 || participants.has(player.id)) {
      throw new RequestError(400, 'Select each player once.');
    }
    if (typeof player.note !== 'string' || player.note.length > 1000) {
      throw new RequestError(400, 'Enter a note up to 1,000 characters for each player.');
    }
    const steps = player.steps === undefined ? {} : sessionSteps(player.steps, catalog.drills);
    if (Object.keys(steps).some((id) => !drillIds.includes(id))) {
      throw new RequestError(400, 'Enter results only for the selected drills.');
    }
    const counts = player.counts === undefined ? {} : sessionCounts(player.counts, drillIds, catalog.drills);
    const practiced = drillIds.filter((id) => !Object.hasOwn(steps, id) && !Object.hasOwn(counts, id));
    participants.set(player.id, {
      note: player.note.trim(),
      details: { type, practiced, steps, ...(Object.keys(counts).length ? { counts } : {}) },
    });
  }
  return participants;
}

export async function recordRosterSession(db, trainerId, body, requestKey, hash, catalog) {
  const key = rosterSessionPrefix + requestKey;
  const { date, type } = body;
  const participants = sessionParticipants(body, type, catalog);
  const { results } = await db.prepare(`SELECT player.id, player.age_band, training.revision, training.state_json
    FROM trainer_players AS player
    LEFT JOIN trainer_training AS training ON training.player_id = player.id
      AND training.revision = (SELECT MAX(revision) FROM trainer_training WHERE player_id = player.id)
    WHERE player.trainer_id = ? AND player.id IN (SELECT value FROM json_each(?))`)
    .bind(trainerId, JSON.stringify([...participants.keys()])).all();
  if (results.length !== participants.size) throw new RequestError(404, 'One or more players are unavailable.');

  const rows = results.map(({ id, age_band, revision, state_json }) => {
    const participant = participants.get(id);
    const { note } = participant;
    const details = stepsFromCounts(participant.details, age_band, catalog.drills);
    const state = state_json ? JSON.parse(state_json) : { steps: {}, approvals: {} };
    state.steps = normalizeMilestoneSteps(state.steps, catalog.drills);
    applySessionSteps(state.steps, details.steps, true);
    return { id, revision: revision ?? 0, note, state, details };
  });

  // Every player is written by the same statement. A stale revision or retry skips the entire insert.
  const inserted = await db.prepare(`WITH entries AS (
      SELECT value AS row, value ->> '$.id' AS player_id, value ->> '$.revision' AS revision FROM json_each(?)
    )
    INSERT INTO trainer_training
      (player_id, revision, request_key, request_hash, state_json, session_date, session_note, session_steps_json)
    SELECT player_id, revision + 1, ?, ?, row -> '$.state', ?, row ->> '$.note', row -> '$.details'
    FROM entries
    WHERE NOT EXISTS (
      SELECT 1 FROM trainer_players AS player
      JOIN trainer_training AS training ON training.player_id = player.id
      WHERE player.trainer_id = ? AND training.request_key = ?
    ) AND NOT EXISTS (
      SELECT 1 FROM entries AS entry
      JOIN trainer_training AS training ON training.player_id = entry.player_id AND training.revision > entry.revision
    )`).bind(JSON.stringify(rows), key, hash, date, trainerId, key).run();
  if (inserted.meta.changes) return;
  const prior = await db.prepare(`SELECT training.request_hash FROM trainer_players AS player
    JOIN trainer_training AS training ON training.player_id = player.id
    WHERE player.trainer_id = ? AND training.request_key = ? LIMIT 1`).bind(trainerId, key).first();
  if (!prior) throw new RequestError(409, 'Player progress changed while saving. Try saving this session again.');
  if (prior.request_hash !== hash) throw new RequestError(409, 'This request key already saved different training details.');
}

export async function listRosterSessions(db, trainerId, before) {
  if (before !== null && !validHistoryId(before)) throw new RequestError(400, 'Choose a valid session history page.');
  const { results } = await db.prepare(`SELECT MIN(training.rowid) AS id, training.session_date AS date,
      COALESCE(json_extract(training.session_steps_json, '$.type'), 'individual') AS type,
      json_group_array(training.player_id) AS players
    FROM trainer_players AS player
    JOIN trainer_training AS training ON training.player_id = player.id
    WHERE player.trainer_id = ? AND training.session_date IS NOT NULL
    GROUP BY CASE WHEN training.request_key LIKE ? THEN training.request_key ELSE CAST(training.rowid AS TEXT) END
    HAVING (? IS NULL OR MIN(training.rowid) < ?)
    ORDER BY id DESC LIMIT ?`)
    .bind(trainerId, rosterSessionPrefix + '%', before === null ? null : Number(before), Number(before), pageSize + 1).all();
  const sessions = results.slice(0, pageSize).map((row) => ({ ...row, players: JSON.parse(row.players) }));
  return { sessions, nextBefore: results.length > pageSize ? sessions.at(-1).id : null };
}

async function rosterSessionRows(db, trainerId, id) {
  if (!validHistoryId(id)) throw new RequestError(404, 'Session unavailable.');
  const { results } = await db.prepare(`WITH selected AS (
      SELECT rowid, request_key FROM trainer_training WHERE rowid = ? AND session_date IS NOT NULL
    )
    SELECT training.rowid AS id, training.player_id, training.revision, training.request_key,
      training.session_date, training.session_note, training.session_steps_json, player.age_band
    FROM selected
    JOIN trainer_training AS training
      ON training.rowid = selected.rowid OR (selected.request_key LIKE ? AND training.request_key = selected.request_key)
    JOIN trainer_players AS player ON player.id = training.player_id
    WHERE player.trainer_id = ? AND training.session_date IS NOT NULL
    ORDER BY player.display_name COLLATE NOCASE, player.id`)
    .bind(Number(id), rosterSessionPrefix + '%', trainerId).all();
  if (!results.some((row) => row.id === Number(id))) throw new RequestError(404, 'Session unavailable.');
  return results;
}

export async function loadRosterSession(db, trainerId, id, drills) {
  const rows = await rosterSessionRows(db, trainerId, id);
  const first = rows[0];
  const { type = 'individual', version = 0 } = sessionDetails(first, drills);
  const players = rows.map((row) => {
    const { steps, counts } = sessionDetails(row, drills);
    return { id: row.player_id, note: row.session_note, steps, ...(counts ? { counts } : {}) };
  });
  return {
    id: Math.min(...rows.map((row) => row.id)),
    version,
    type,
    date: first.session_date,
    drillIds: listedSessionDrills(rows, drills),
    players,
    legacy: !first.request_key.startsWith(rosterSessionPrefix),
  };
}

function replayProgress(history, editedId, editedSteps, catalog) {
  const state = { steps: {}, approvals: {} };
  let recordedApprovals = {};
  for (const row of history) {
    const { steps: savedSteps, approvals: savedApprovals } = JSON.parse(row.state_json);
    if (row.request_key === demoBaselineKey) {
      applySessionSteps(state.steps, normalizeMilestoneSteps(savedSteps, catalog.drills), false);
    } else if (row.session_date) {
      const results = row.id === editedId ? editedSteps : sessionDetails(row, catalog.drills).steps;
      applySessionSteps(state.steps, results, row.request_key.startsWith(rosterSessionPrefix));
    } else {
      // An approval row adds a timestamp to the previous snapshot. Edit rows can only remove approvals.
      for (const [key, time] of Object.entries(savedApprovals)) {
        if (recordedApprovals[key] !== time) state.approvals[key] = time;
      }
    }
    if (Object.keys(state.approvals).length) removeInvalidApprovals(state.approvals, state.steps, catalog);
    recordedApprovals = savedApprovals;
  }

  // Keep only approvals still valid in both the existing record and the corrected replay.
  for (const key of Object.keys(state.approvals)) {
    if (state.approvals[key] !== recordedApprovals[key]) delete state.approvals[key];
  }
  return state;
}

function listedSessionDrills(rows, drills) {
  return [...new Set(rows.flatMap((row) => {
    const { steps, counts, practiced } = sessionDetails(row, drills);
    return [...Object.keys(steps), ...Object.keys(counts ?? {}), ...practiced];
  }))];
}

export async function editRosterSession(db, trainerId, id, body, requestKey, hash, catalog) {
  const originals = await rosterSessionRows(db, trainerId, id);
  const canonicalId = Math.min(...originals.map((row) => row.id));
  const key = `session-edit:${canonicalId}:${requestKey}`;
  const lookupRetry = async () => {
    const prior = await db.prepare('SELECT request_hash FROM trainer_training WHERE player_id = ? AND request_key = ?')
      .bind(originals[0].player_id, key).first();
    if (prior && prior.request_hash !== hash) throw new RequestError(409, 'This request key already saved different training details.');
    return Boolean(prior);
  };
  if (await lookupRetry()) return originals.length;

  const { version, date } = body;
  if (!Number.isSafeInteger(version) || version < 0) throw new RequestError(400, 'Send a valid session version.');
  const { type = 'individual' } = sessionDetails(originals[0], catalog.drills);
  const oldDrills = new Set(listedSessionDrills(originals, catalog.drills));
  const editableDrills = [...catalog.drills, ...(catalog.retiredDrills ?? []).filter(({ id }) => oldDrills.has(id))];
  const participants = sessionParticipants(body, type, { ...catalog, drills: editableDrills });
  if (originals.length !== participants.size || originals.some((row) => !participants.has(row.player_id))) {
    throw new RequestError(400, 'Keep the original players when editing a session.');
  }

  const playerIds = JSON.stringify([...participants.keys()]);
  const { results } = await db.prepare(`SELECT rowid AS id, player_id, revision, request_key, state_json, session_date, session_steps_json
    FROM trainer_training WHERE player_id IN (SELECT value FROM json_each(?)) ORDER BY revision`).bind(playerIds).all();
  const histories = new Map([...participants.keys()].map((playerId) => [playerId, []]));
  for (const row of results) histories.get(row.player_id).push(row);
  const staleSession = originals.some((row) => {
    const current = histories.get(row.player_id).find((entry) => entry.id === row.id);
    return !current || (sessionDetails(current, catalog.drills).version ?? 0) !== version;
  });
  if (staleSession) {
    if (await lookupRetry()) return originals.length;
    throw new RequestError(409, 'This session changed. Close it and reopen it before editing again.');
  }

  const updates = originals.map((row) => {
    const participant = participants.get(row.player_id);
    const { note } = participant;
    const details = stepsFromCounts(participant.details, row.age_band, editableDrills);
    const history = histories.get(row.player_id);
    return {
      id: row.id,
      playerId: row.player_id,
      revision: history.at(-1).revision + 1,
      note,
      details: { ...details, version: version + 1 },
      state: replayProgress(history, row.id, details.steps, catalog),
    };
  });

  // The new progress revisions serve as the concurrency check. A competing write aborts both statements.
  try {
    await db.batch([
      db.prepare(`INSERT INTO trainer_training
        (player_id, revision, request_key, request_hash, state_json, session_date, session_note, session_steps_json)
        SELECT value ->> '$.playerId', value ->> '$.revision', ?, ?, value -> '$.state', NULL, '', '{}'
        FROM json_each(?)`).bind(key, hash, JSON.stringify(updates)),
      db.prepare(`WITH edits AS (SELECT value, value ->> '$.id' AS id FROM json_each(?))
        UPDATE trainer_training SET session_date = ?, session_note = edits.value ->> '$.note',
          session_steps_json = edits.value -> '$.details'
        FROM edits WHERE trainer_training.rowid = edits.id`).bind(JSON.stringify(updates), date),
    ]);
  } catch (error) {
    if (await lookupRetry()) return originals.length;
    const { results: latest } = await db.prepare(`SELECT player_id, MAX(revision) AS revision FROM trainer_training
      WHERE player_id IN (SELECT value FROM json_each(?)) GROUP BY player_id`).bind(playerIds).all();
    if (latest.some((row) => row.revision >= histories.get(row.player_id).at(-1).revision + 1)) {
      throw new RequestError(409, 'Training progress changed. Close this session and reopen it before saving again.');
    }
    throw error;
  }
  return originals.length;
}

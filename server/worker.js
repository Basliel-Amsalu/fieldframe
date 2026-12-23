import { InputError, csvCell, normalizeAnswers, normalizeDraft } from './schema.js';

const dayMs = 86_400_000;
const maxAge = 7 * dayMs;
const baseHeaders = {
  'Cache-Control': 'private, no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin',
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8', ...extra } });
}

function id() { return crypto.randomUUID(); }
function token() { return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); }
async function digest(value) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map((n) => n.toString(16).padStart(2, '0')).join(''); }
function stamp() { return new Date().toISOString(); }

async function body(request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new InputError('Send JSON with the correct content type.', 415);
  const raw = await request.text();
  if (raw.length > 16_000) throw new InputError('Request is too large.', 413);
  try { return JSON.parse(raw); } catch { throw new InputError('Invalid JSON.'); }
}

function guardWrite(request, url) {
  if (request.headers.get('origin') !== url.origin) throw new InputError('This action must start from this site.', 403);
}

function getToken(request) {
  const match = request.headers.get('cookie')?.match(/(?:^|;\s*)ff_session=([A-Za-z0-9_-]+)/);
  return match?.[1] ?? null;
}

async function workspace(request, env, { create = false } = {}) {
  const current = getToken(request);
  if (current) {
    const record = await env.DB.prepare('SELECT w.id, w.expires_at FROM sessions s JOIN workspaces w ON w.id=s.workspace_id WHERE s.token_hash=? AND s.expires_at>? AND w.expires_at>?').bind(await digest(current), stamp(), stamp()).first();
    if (record) return { id: record.id, expiresAt: record.expires_at, cookie: null };
  }
  if (!create) throw new InputError('Open your studio to start a demo workspace.', 401);
  const workspaceId = id();
  const sessionToken = token();
  const now = stamp();
  const expiresAt = new Date(Date.now() + maxAge).toISOString();
  await env.DB.prepare('DELETE FROM workspaces WHERE id IN (SELECT id FROM workspaces WHERE expires_at<? ORDER BY expires_at LIMIT 10)').bind(now).run();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO workspaces (id,expires_at,created_at) VALUES (?,?,?)').bind(workspaceId, expiresAt, now),
    env.DB.prepare('INSERT INTO sessions (token_hash,workspace_id,expires_at) VALUES (?,?,?)').bind(await digest(sessionToken), workspaceId, expiresAt),
  ]);
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return { id: workspaceId, expiresAt, cookie: `ff_session=${sessionToken}; Max-Age=604800; Path=/; HttpOnly; SameSite=Strict${secure}` };
}

async function ownerForm(env, workspaceId, formId) {
  const record = await env.DB.prepare('SELECT * FROM forms WHERE id=? AND workspace_id=?').bind(formId, workspaceId).first();
  if (!record) throw new InputError('Form not found in this workspace.', 404);
  return record;
}

function formView(record) {
  return {
    id: record.id,
    draft: JSON.parse(record.draft_json),
    draftRev: record.draft_rev,
    publishedRev: record.published_rev,
    shareToken: record.share_token,
    archived: Boolean(record.archived),
    createdAt: record.created_at,
    updatedAt: record.updated_at,
    responseCount: record.response_count ?? undefined,
  };
}

async function ownerRoutes(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  if (method !== 'GET') guardWrite(request, url);
  const account = await workspace(request, env, { create: path === '/api/workspace' && method === 'GET' });
  if (path === '/api/workspace' && method === 'GET') return json({ expiresAt: account.expiresAt }, 200, account.cookie ? { 'Set-Cookie': account.cookie } : {});

  if (path === '/api/forms' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT f.*, (SELECT COUNT(*) FROM responses r WHERE r.form_id=f.id) AS response_count FROM forms f WHERE f.workspace_id=? ORDER BY f.updated_at DESC LIMIT 20').bind(account.id).all();
    return json({ forms: rows.results.map(formView), expiresAt: account.expiresAt });
  }
  if (path === '/api/forms' && method === 'POST') {
    const input = await body(request);
    const draft = normalizeDraft({ title: input.title ?? 'Untitled form', description: '', questions: [] });
    const formId = id();
    const now = stamp();
    const result = await env.DB.prepare('INSERT INTO forms (id,workspace_id,title,description,draft_json,draft_rev,published_rev,share_token,archived,created_at,updated_at) SELECT ?,w.id,?,?,?,1,NULL,?,0,?,? FROM workspaces w WHERE w.id=? AND (SELECT COUNT(*) FROM forms WHERE workspace_id=w.id)<20').bind(formId, draft.title, draft.description, JSON.stringify(draft), token(), now, now, account.id).run();
    if (!result.meta.changes) throw new InputError('This demo workspace has reached 20 forms.', 409);
    return json({ form: formView(await ownerForm(env, account.id, formId)) }, 201);
  }

  const match = path.match(/^\/api\/forms\/([0-9a-f-]{36})(?:\/(publish|unpublish|archive|restore|responses|export))?$/);
  if (!match) throw new InputError('Endpoint not found.', 404);
  const formId = match[1];
  const action = match[2] ?? '';
  const record = await ownerForm(env, account.id, formId);

  if (!action && method === 'GET') return json({ form: formView(record) });
  if (!action && method === 'PUT') {
    if (record.archived) throw new InputError('Restore this form before editing.', 409);
    const input = await body(request);
    if (!Number.isInteger(input.draftRev) || input.draftRev < 1) throw new InputError('A draft revision is required.');
    const draft = normalizeDraft(input.draft);
    const result = await env.DB.prepare('UPDATE forms SET title=?,description=?,draft_json=?,draft_rev=draft_rev+1,updated_at=? WHERE id=? AND workspace_id=? AND draft_rev=? AND archived=0').bind(draft.title, draft.description, JSON.stringify(draft), stamp(), formId, account.id, input.draftRev).run();
    if (!result.meta.changes) throw new InputError('This form changed in another tab. Reload before editing.', 409);
    return json({ form: formView(await ownerForm(env, account.id, formId)) });
  }
  if (action === 'publish' && method === 'POST') {
    if (record.archived) throw new InputError('Restore this form before publishing.', 409);
    const input = await body(request);
    if (input.draftRev !== record.draft_rev) throw new InputError('This draft changed. Reload before publishing.', 409);
    const draft = normalizeDraft(JSON.parse(record.draft_json), { publish: true });
    const now = stamp();
    const results = await env.DB.batch([
      env.DB.prepare('INSERT INTO form_versions (form_id,revision,schema_json,published_at) SELECT id,draft_rev,draft_json,? FROM forms WHERE id=? AND workspace_id=? AND draft_rev=? ON CONFLICT(form_id,revision) DO NOTHING').bind(now, formId, account.id, input.draftRev),
      env.DB.prepare('UPDATE forms SET published_rev=draft_rev,updated_at=? WHERE id=? AND workspace_id=? AND draft_rev=? AND archived=0').bind(now, formId, account.id, input.draftRev),
    ]);
    if (!results[1].meta.changes) throw new InputError('This draft changed. Reload before publishing.', 409);
    return json({ form: formView(await ownerForm(env, account.id, formId)), published: draft.title });
  }
  if (action === 'unpublish' && method === 'POST') {
    if (record.archived) throw new InputError('Restore this form before changing its sharing state.', 409);
    await env.DB.prepare('UPDATE forms SET published_rev=NULL,updated_at=? WHERE id=? AND workspace_id=?').bind(stamp(), formId, account.id).run();
    return json({ form: formView(await ownerForm(env, account.id, formId)) });
  }
  if ((action === 'archive' || action === 'restore') && method === 'POST') {
    await env.DB.prepare('UPDATE forms SET archived=?,published_rev=NULL,updated_at=? WHERE id=? AND workspace_id=?').bind(action === 'archive' ? 1 : 0, stamp(), formId, account.id).run();
    return json({ form: formView(await ownerForm(env, account.id, formId)) });
  }
  if (action === 'responses' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT r.id,r.revision,r.answers_json,r.submitted_at,v.schema_json FROM responses r JOIN form_versions v ON v.form_id=r.form_id AND v.revision=r.revision WHERE r.form_id=? ORDER BY r.submitted_at DESC LIMIT 100').bind(formId).all();
    return json({ responses: rows.results.map((row) => ({ id: row.id, revision: row.revision, answers: JSON.parse(row.answers_json), schema: JSON.parse(row.schema_json), submittedAt: row.submitted_at })) });
  }
  if (action === 'export' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT r.id,r.revision,r.answers_json,r.submitted_at,v.schema_json FROM responses r JOIN form_versions v ON v.form_id=r.form_id AND v.revision=r.revision WHERE r.form_id=? ORDER BY r.submitted_at ASC LIMIT 100').bind(formId).all();
    const csv = ['response_id,submitted_at,form_revision,question_id,question_label,answer'];
    for (const row of rows.results) {
      const schema = JSON.parse(row.schema_json);
      const answers = JSON.parse(row.answers_json);
      for (const question of schema.questions) if (Object.hasOwn(answers, question.id)) {
        csv.push([row.id, row.submitted_at, row.revision, question.id, question.label, answers[question.id]].map(csvCell).join(','));
      }
    }
    return new Response(`\uFEFF${csv.join('\r\n')}\r\n`, { headers: { ...baseHeaders, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="fieldframe-${formId}.csv"` } });
  }
  throw new InputError('Endpoint not found.', 404);
}

async function publicRoutes(request, env, url) {
  const match = url.pathname.match(/^\/api\/public\/([A-Za-z0-9_-]{32})(?:\/responses)?$/);
  if (!match) throw new InputError('Form not found.', 404);
  const isSubmission = url.pathname.endsWith('/responses');
  if ((isSubmission && request.method !== 'POST') || (!isSubmission && request.method !== 'GET')) throw new InputError('Endpoint not found.', 404);
  const record = await env.DB.prepare('SELECT f.id,f.published_rev,v.schema_json FROM forms f JOIN workspaces w ON w.id=f.workspace_id JOIN form_versions v ON v.form_id=f.id AND v.revision=f.published_rev WHERE f.share_token=? AND f.archived=0 AND w.expires_at>?').bind(match[1], stamp()).first();
  if (!record) throw new InputError('This form is unavailable.', 404);
  const schema = JSON.parse(record.schema_json);
  if (!isSubmission) return json({ form: { title: schema.title, description: schema.description, questions: schema.questions, revision: record.published_rev } });

  guardWrite(request, url);
  const input = await body(request);
  if (typeof input.requestKey !== 'string' || !/^[0-9a-f-]{36}$/.test(input.requestKey)) throw new InputError('A valid submission key is required.');
  if (input.revision !== record.published_rev) throw new InputError('This form changed. Reload it before submitting.', 409);
  const answers = normalizeAnswers(schema, input.answers);
  const payload = JSON.stringify(answers);
  const payloadHash = await digest(`${record.published_rev}:${payload}`);
  const existing = await env.DB.prepare('SELECT id,payload_hash FROM responses WHERE form_id=? AND request_key=?').bind(record.id, input.requestKey).first();
  if (existing) {
    if (existing.payload_hash !== payloadHash) throw new InputError('This submission key was already used for different answers.', 409);
    return json({ accepted: true, responseId: existing.id, duplicate: true });
  }
  const responseId = id();
  const now = stamp();
  const today = now.slice(0, 10);
  let result;
  try {
    result = await env.DB.prepare(`INSERT INTO responses (id,form_id,revision,request_key,payload_hash,answers_json,submitted_at)
      SELECT ?,f.id,?,?,?, ?,? FROM forms f WHERE f.id=? AND f.share_token=? AND f.published_rev=? AND f.archived=0
      AND (SELECT COUNT(*) FROM responses WHERE form_id=f.id)<100
      AND (SELECT COUNT(*) FROM responses WHERE form_id=f.id AND submitted_at>=?)<20`).bind(responseId, record.published_rev, input.requestKey, payloadHash, payload, now, record.id, match[1], record.published_rev, today).run();
  } catch (error) {
    const raced = await env.DB.prepare('SELECT id,payload_hash FROM responses WHERE form_id=? AND request_key=?').bind(record.id, input.requestKey).first();
    if (!raced) throw error;
    if (raced.payload_hash !== payloadHash) throw new InputError('This submission key was already used for different answers.', 409);
    return json({ accepted: true, responseId: raced.id, duplicate: true });
  }
  if (!result.meta.changes) throw new InputError('This form is closed or its demo response limit was reached.', 409);
  return json({ accepted: true, responseId, duplicate: false }, 201);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/public/')) return await publicRoutes(request, env, url);
      if (url.pathname.startsWith('/api/')) return await ownerRoutes(request, env, url);
      return env.ASSETS.fetch(request);
    } catch (error) {
      if (error instanceof InputError) return json({ error: error.message }, error.status);
      console.error('Fieldframe application exception', error?.constructor?.name ?? 'UnknownError');
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  },
};

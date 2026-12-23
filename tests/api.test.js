import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../server/worker.js';
import { localDb } from '../scripts/local-db.mjs';

const origin = 'http://fieldframe.test';

function harness() {
  const DB = localDb();
  const env = { DB, ASSETS: { fetch: () => new Response('asset') } };
  async function call(method, path, data, cookie, from = origin) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers.Origin = from;
    const response = await worker.fetch(new Request(`${origin}${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) }), env);
    const value = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text();
    return { response, value };
  }
  return { DB, call };
}

async function owner(call) {
  const first = await call('GET', '/api/workspace');
  assert.equal(first.response.status, 200);
  assert.match(first.response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  return first.response.headers.get('set-cookie').split(';')[0];
}

function draft() {
  return {
    title: 'Workshop check-in',
    description: 'Fictional workshop. Do not enter personal information.',
    questions: [
      { id: 'goal_question', label: 'What brings you here?', help: '', kind: 'choice', required: true, options: ['Learn', 'Build'], showWhen: null },
      { id: 'build_question', label: 'What will you build?', help: '', kind: 'short', required: true, options: [], showWhen: { questionId: 'goal_question', equals: 'Build' } },
      { id: 'note_question', label: 'Anything else?', help: '', kind: 'long', required: false, options: [], showWhen: null },
    ],
  };
}

test('published revisions, branches, idempotent submissions, and historical export', async () => {
  const { DB, call } = harness();
  try {
    const cookie = await owner(call);
    const created = await call('POST', '/api/forms', { title: 'Workshop check-in' }, cookie);
    assert.equal(created.response.status, 201);
    const formId = created.value.form.id;
    const shareToken = created.value.form.shareToken;
    const saved = await call('PUT', `/api/forms/${formId}`, { draftRev: 1, draft: draft() }, cookie);
    assert.equal(saved.response.status, 200);
    const published = await call('POST', `/api/forms/${formId}/publish`, { draftRev: 2 }, cookie);
    assert.equal(published.response.status, 200);
    const publicForm = await call('GET', `/api/public/${shareToken}`);
    assert.equal(publicForm.response.status, 200);
    assert.equal(publicForm.value.form.revision, 2);

    const requestKey = crypto.randomUUID();
    const submit = { requestKey, revision: 2, answers: { goal_question: 'Build', build_question: '=SUM(1,2)', note_question: 'A tiny app' } };
    const accepted = await call('POST', `/api/public/${shareToken}/responses`, submit);
    assert.equal(accepted.response.status, 201);
    assert.equal(accepted.value.duplicate, false);
    const replay = await call('POST', `/api/public/${shareToken}/responses`, submit);
    assert.equal(replay.response.status, 200);
    assert.equal(replay.value.responseId, accepted.value.responseId);
    assert.equal(replay.value.duplicate, true);
    const changedReplay = await call('POST', `/api/public/${shareToken}/responses`, { ...submit, answers: { goal_question: 'Learn' } });
    assert.equal(changedReplay.response.status, 409);
    const hiddenAnswer = await call('POST', `/api/public/${shareToken}/responses`, { requestKey: crypto.randomUUID(), revision: 2, answers: { goal_question: 'Learn', build_question: 'should be hidden' } });
    assert.equal(hiddenAnswer.response.status, 400);
    const required = await call('POST', `/api/public/${shareToken}/responses`, { requestKey: crypto.randomUUID(), revision: 2, answers: { goal_question: 'Build' } });
    assert.equal(required.response.status, 400);

    const changed = draft();
    changed.questions[1].label = 'Describe your build';
    const newDraft = await call('PUT', `/api/forms/${formId}`, { draftRev: 2, draft: changed }, cookie);
    assert.equal(newDraft.response.status, 200);
    assert.equal((await call('GET', `/api/public/${shareToken}`)).value.form.questions[1].label, 'What will you build?');
    assert.equal((await call('POST', `/api/forms/${formId}/publish`, { draftRev: 3 }, cookie)).response.status, 200);
    assert.equal((await call('GET', `/api/public/${shareToken}`)).value.form.questions[1].label, 'Describe your build');
    const history = await call('GET', `/api/forms/${formId}/responses`, undefined, cookie);
    assert.equal(history.value.responses[0].schema.questions[1].label, 'What will you build?');
    const exportResult = await call('GET', `/api/forms/${formId}/export`, undefined, cookie);
    assert.equal(exportResult.response.status, 200);
    assert.match(exportResult.value, /'\=SUM\(1,2\)/);
    assert.match(exportResult.value, /What will you build\?/);
  } finally { DB.close(); }
});

test('owner boundaries, origin checks, share lifecycle, and expired workspaces', async () => {
  const { DB, call } = harness();
  try {
    const alice = await owner(call);
    const bob = await owner(call);
    const created = await call('POST', '/api/forms', { title: 'Private draft' }, alice);
    const formId = created.value.form.id;
    const shareToken = created.value.form.shareToken;
    assert.equal((await call('GET', `/api/forms/${formId}`, undefined, bob)).response.status, 404);
    assert.equal((await call('PUT', `/api/forms/${formId}`, { draftRev: 1, draft: draft() }, bob)).response.status, 404);
    assert.equal((await call('POST', '/api/forms', { title: 'Cross-site' }, alice, 'https://other.example')).response.status, 403);
    assert.equal((await call('GET', `/api/public/${shareToken}`)).response.status, 404);
    await call('PUT', `/api/forms/${formId}`, { draftRev: 1, draft: draft() }, alice);
    await call('POST', `/api/forms/${formId}/publish`, { draftRev: 2 }, alice);
    assert.equal((await call('GET', `/api/public/${shareToken}`)).response.status, 200);
    assert.equal((await call('POST', `/api/forms/${formId}/unpublish`, {}, alice)).response.status, 200);
    assert.equal((await call('GET', `/api/public/${shareToken}`)).response.status, 404);
    await call('POST', `/api/forms/${formId}/publish`, { draftRev: 2 }, alice);
    await call('POST', `/api/forms/${formId}/archive`, {}, alice);
    assert.equal((await call('GET', `/api/public/${shareToken}`)).response.status, 404);
    await call('POST', `/api/forms/${formId}/restore`, {}, alice);
    assert.equal((await call('GET', `/api/public/${shareToken}`)).response.status, 404);
    await call('POST', `/api/forms/${formId}/publish`, { draftRev: 2 }, alice);
    await DB.prepare('UPDATE workspaces SET expires_at=? WHERE id=(SELECT workspace_id FROM forms WHERE id=?)').bind('2000-01-01T00:00:00.000Z', formId).run();
    assert.equal((await call('GET', `/api/public/${shareToken}`)).response.status, 404);
  } finally { DB.close(); }
});

test('invalid branch references and stale draft edits are rejected', async () => {
  const { DB, call } = harness();
  try {
    const cookie = await owner(call);
    const created = await call('POST', '/api/forms', { title: 'Branching' }, cookie);
    const formId = created.value.form.id;
    const malformed = draft();
    malformed.questions[1].showWhen.questionId = 'later_question';
    assert.equal((await call('PUT', `/api/forms/${formId}`, { draftRev: 1, draft: malformed }, cookie)).response.status, 400);
    assert.equal((await call('PUT', `/api/forms/${formId}`, { draftRev: 1, draft: draft() }, cookie)).response.status, 200);
    assert.equal((await call('PUT', `/api/forms/${formId}`, { draftRev: 1, draft: draft() }, cookie)).response.status, 409);
    assert.equal((await call('POST', `/api/forms/${formId}/publish`, { draftRev: 1 }, cookie)).response.status, 409);
  } finally { DB.close(); }
});

test('free-demo storage caps and expired workspace cleanup', async () => {
  const { DB, call } = harness();
  try {
    const cookie = await owner(call);
    let firstId = '';
    for (let index = 0; index < 20; index++) {
      const created = await call('POST', '/api/forms', { title: `Form ${index + 1}` }, cookie);
      assert.equal(created.response.status, 201);
      if (index === 0) firstId = created.value.form.id;
    }
    assert.equal((await call('POST', '/api/forms', { title: 'Over quota' }, cookie)).response.status, 409);
    await DB.prepare('UPDATE workspaces SET expires_at=? WHERE id=(SELECT workspace_id FROM forms WHERE id=?)').bind('2000-01-01T00:00:00.000Z', firstId).run();
    await owner(call);
    const remaining = await DB.prepare('SELECT COUNT(*) AS total FROM forms WHERE id=?').bind(firstId).first();
    assert.equal(remaining.total, 0);
  } finally { DB.close(); }
});

test('public response quota stops the twenty-first submission of a day', async () => {
  const { DB, call } = harness();
  try {
    const cookie = await owner(call);
    const created = await call('POST', '/api/forms', { title: 'Bounded form' }, cookie);
    const { id: formId, shareToken } = created.value.form;
    await call('PUT', `/api/forms/${formId}`, { draftRev: 1, draft: draft() }, cookie);
    await call('POST', `/api/forms/${formId}/publish`, { draftRev: 2 }, cookie);
    for (let index = 0; index < 20; index++) {
      const result = await call('POST', `/api/public/${shareToken}/responses`, { requestKey: crypto.randomUUID(), revision: 2, answers: { goal_question: 'Learn' } });
      assert.equal(result.response.status, 201);
    }
    const blocked = await call('POST', `/api/public/${shareToken}/responses`, { requestKey: crypto.randomUUID(), revision: 2, answers: { goal_question: 'Learn' } });
    assert.equal(blocked.response.status, 409);
    const count = await DB.prepare('SELECT COUNT(*) AS total FROM responses WHERE form_id=?').bind(formId).first();
    assert.equal(count.total, 20);
  } finally { DB.close(); }
});

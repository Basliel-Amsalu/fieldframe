import { useEffect, useState } from 'react';
import { api } from './api';
import { Builder } from './Builder';
import { Questions, isVisible } from './Questions';
import type { Draft, Form, Question, ResponseItem } from './types';

type Tab = 'build' | 'share' | 'responses';

const sample: Draft = {
  title: 'The better workshop',
  description: 'A fictional sample form. Tell us what would make a workshop more useful.',
  questions: [
    { id: 'sample_goal', label: 'What would you like to leave with?', help: 'Choose the result that matters most.', kind: 'choice', required: true, options: ['A new skill', 'A finished prototype', 'New collaborators'], showWhen: null },
    { id: 'sample_build', label: 'What would you build?', help: 'A sentence is enough.', kind: 'short', required: true, options: [], showWhen: { questionId: 'sample_goal', equals: 'A finished prototype' } },
    { id: 'sample_note', label: 'Anything we should know?', help: 'Please avoid personal or sensitive information.', kind: 'long', required: false, options: [], showWhen: null },
  ],
};

function date(value: string) { return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
function status(form: Form) { return form.archived ? 'Archived' : form.publishedRev ? 'Published' : 'Draft'; }

export function Studio({ onHome }: { onHome: () => void }) {
  const [forms, setForms] = useState<Form[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState<Tab>('build');
  const [responses, setResponses] = useState<ResponseItem[] | null>(null);
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, string>>({});
  const [expiresAt, setExpiresAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const form = forms.find((item) => item.id === selected) ?? null;
  const dirty = Boolean(form && draft && JSON.stringify(form.draft) !== JSON.stringify(draft));

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const account = await api.workspace();
        const listing = await api.forms();
        if (active) { setExpiresAt(account.expiresAt); setForms(listing.forms); if (listing.forms[0]) { setSelected(listing.forms[0].id); setDraft(listing.forms[0].draft); } }
      } catch (cause) { if (active) setError((cause as Error).message); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (tab !== 'responses' || !form) return;
    let active = true;
    setResponses(null);
    api.responses(form.id).then(({ responses: rows }) => { if (active) setResponses(rows); }).catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [tab, form?.id]);

  function apply(next: Form) {
    setForms((current) => current.map((item) => item.id === next.id ? { ...next, responseCount: item.responseCount } : item));
    setDraft(next.draft);
  }
  function choose(next: Form) {
    if (dirty && !window.confirm('Discard your unsaved changes?')) return;
    setSelected(next.id); setDraft(next.draft); setPreviewAnswers({}); setTab('build'); setError(''); setNotice('');
  }
  async function create(useSample = false) {
    if (dirty && !window.confirm('Discard your unsaved changes?')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { form: created } = await api.create(useSample ? sample.title : 'Untitled form');
      const next = useSample ? (await api.save(created.id, created.draftRev, sample)).form : created;
      setForms((current) => [next, ...current]); setSelected(next.id); setDraft(next.draft); setTab('build'); setPreviewAnswers({});
      setNotice(useSample ? 'Sample loaded. Edit it before sharing.' : 'Blank form ready. Start with a question.');
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!form || !draft) return;
    setBusy(true); setError(''); setNotice('');
    try { const { form: next } = await api.save(form.id, form.draftRev, draft); apply(next); setNotice('Draft saved. Published forms keep their previous revision until you publish again.'); }
    catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  async function act(action: 'publish' | 'unpublish' | 'archive' | 'restore') {
    if (!form) return;
    if (action === 'publish' && dirty) { setError('Save your draft before publishing.'); setTab('build'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const result = action === 'publish' ? await api.publish(form.id, form.draftRev) : action === 'unpublish' ? await api.unpublish(form.id) : action === 'archive' ? await api.archive(form.id) : await api.restore(form.id);
      apply(result.form);
      setNotice(action === 'publish' ? 'Form is live. Share its link when you are ready.' : action === 'unpublish' ? 'Link closed. Earlier responses remain in your studio.' : action === 'archive' ? 'Form archived and its link closed.' : 'Form restored as a private draft.');
      if (action === 'publish') setTab('share');
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  async function copyLink() {
    if (!form) return;
    try { await navigator.clipboard.writeText(`${window.location.origin}/f/${form.shareToken}`); setNotice('Public link copied.'); }
    catch { setError('Clipboard access is unavailable. Select and copy the link below.'); }
  }
  function previewAnswer(id: string, value: string) {
    if (!draft) return;
    const next = { ...previewAnswers, [id]: value };
    for (const question of draft.questions) if (!isVisible(question, next)) delete next[question.id];
    setPreviewAnswers(next);
  }

  return <div className="studio-shell"><aside className="studio-sidebar"><button className="brand brand-button studio-brand" onClick={() => { if (!dirty || window.confirm('Discard your unsaved changes?')) onHome(); }}><span className="brand-mark">F<span>.</span></span><span>fieldframe</span></button><div className="sidebar-section-label">YOUR WORKSPACE</div><div className="sidebar-heading"><span>Forms</span><span>{forms.length} / 20</span></div><button className="sidebar-create" onClick={() => create()} disabled={busy || loading}>+ New form</button><div className="form-list" aria-label="Your forms">{forms.map((item) => <button className={`form-list-item ${item.id === selected ? 'active' : ''}`} key={item.id} onClick={() => choose(item)}><span className="form-list-icon">▤</span><span><strong>{item.draft.title}</strong><small>{status(item)} · {item.responseCount ?? 0} {(item.responseCount ?? 0) === 1 ? 'response' : 'responses'}</small></span></button>)}</div><div className="sidebar-bottom"><div className="sidebar-star">✳</div><p>A thoughtful question<br />changes everything.</p><small>Demo workspace expires {expiresAt ? new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(expiresAt)) : 'in seven days'}.</small></div></aside>
    <div className="studio-main"><header className="studio-topbar"><div><span className="section-label">FORM STUDIO / {form ? status(form).toUpperCase() : 'GET STARTED'}</span><h1>{form ? form.draft.title : 'Your studio'}</h1></div><div className="topbar-actions">{form && draft && tab === 'build' && <><span className={`save-status ${dirty ? 'unsaved' : ''}`}>{dirty ? '● Unsaved changes' : '✓ Saved'}</span><button className="primary-button small" onClick={save} disabled={busy || !dirty || form.archived}>Save draft</button></>}{form && form.publishedRev && <a href={`/f/${form.shareToken}`} target="_blank" rel="noopener noreferrer" className="outline-button">View live ↗</a>}</div></header>
      {error && <div className="studio-alert" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
      {notice && <div className="studio-notice" role="status"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss notice">×</button></div>}
      {loading ? <div className="studio-empty" role="status">Opening your studio…</div> : !form || !draft ? <div className="studio-empty"><div className="empty-illustration" aria-hidden="true"><span>?</span><span>✳</span><span>↗</span></div><span className="section-label">A FRESH PAGE</span><h2>Start with a<br /><em>good question.</em></h2><p>Create a blank form, or explore a fictional workshop example to see branching in action.</p><div className="empty-actions"><button className="primary-button" onClick={() => create()} disabled={busy}>Create a form ↗</button><button className="outline-button" onClick={() => create(true)} disabled={busy}>Use sample form</button></div></div>
        : <><nav className="studio-tabs" aria-label="Form sections"><button className={tab === 'build' ? 'active' : ''} onClick={() => setTab('build')}>01 <span>Build</span></button><button className={tab === 'share' ? 'active' : ''} onClick={() => setTab('share')}>02 <span>Share</span></button><button className={tab === 'responses' ? 'active' : ''} onClick={() => setTab('responses')}>03 <span>Responses</span></button></nav>
          {tab === 'build' && <div className="build-workspace"><div className="build-main"><div className="panel-heading"><div><span className="section-label">01 / SHAPE THE FORM</span><h2>Ask with intention.</h2></div><span className="revision-tag">DRAFT REV {String(form.draftRev).padStart(2, '0')}</span></div><Builder draft={draft} onChange={setDraft} disabled={busy || form.archived} /><div className="editor-actions"><button className="primary-button" onClick={save} disabled={busy || !dirty || form.archived}>Save draft <span aria-hidden="true">↗</span></button><p>Changes to a live form stay private until you publish a new revision.</p></div></div><aside className="preview-rail"><div className="preview-heading"><span>LIVE PREVIEW</span><span>↗</span></div><div className="preview-paper"><div className="preview-brand">F.</div><h3>{draft.title || 'Untitled form'}</h3><p>{draft.description || 'Your introduction will appear here.'}</p><Questions draft={draft} answers={previewAnswers} onAnswer={previewAnswer} preview /></div></aside></div>}
          {tab === 'share' && <div className="content-panel"><div className="panel-heading"><div><span className="section-label">02 / MAKE IT PUBLIC</span><h2>Ready to listen?</h2></div><span className={`state-badge ${form.publishedRev ? 'is-live' : ''}`}>{status(form)}</span></div><p className="panel-lead">Publishing creates a fixed snapshot of the current draft. New edits stay private until you publish again; previous responses keep their original question wording.</p>{form.publishedRev ? <div className="share-card"><div className="share-card-icon">↗</div><div><span className="mini-label">PUBLIC LINK · REVISION {form.publishedRev}</span><label htmlFor="share-link">Copy and share when ready</label><input id="share-link" readOnly onFocus={(event) => event.currentTarget.select()} value={`${window.location.origin}/f/${form.shareToken}`} /><div className="share-actions"><button className="primary-button small" onClick={copyLink}>Copy link</button><a href={`/f/${form.shareToken}`} target="_blank" rel="noopener noreferrer" className="outline-button">Open form ↗</a></div></div></div> : <div className="share-placeholder"><span>✳</span><p>This form has no public link yet.</p></div>}<div className="settings-grid"><div><span className="mini-label">PUBLISHING</span><h3>{dirty ? 'Save before publishing' : form.publishedRev === form.draftRev ? 'Current draft is live' : 'A new revision is ready'}</h3><p>{dirty ? 'Your latest edits are still in this browser.' : 'Publishing replaces what new respondents see, while keeping old responses tied to their original revision.'}</p><button className="secondary-button" onClick={() => act('publish')} disabled={busy || dirty || form.archived || draft.questions.length === 0 || form.publishedRev === form.draftRev}>{form.publishedRev ? 'Publish new revision' : 'Publish form'}</button></div><div><span className="mini-label">LIFECYCLE</span><h3>Keep control of the link</h3><p>Unpublishing closes the public form. Archiving also hides it from your active list; neither action erases earlier responses.</p><div className="settings-actions">{form.publishedRev && <button className="text-button" onClick={() => act('unpublish')} disabled={busy}>Unpublish</button>}{form.archived ? <button className="text-button" onClick={() => act('restore')} disabled={busy}>Restore form</button> : <button className="text-button danger" onClick={() => act('archive')} disabled={busy}>Archive form</button>}</div></div></div></div>}
          {tab === 'responses' && <div className="content-panel"><div className="panel-heading"><div><span className="section-label">03 / THE ANSWERS</span><h2>What people said.</h2></div><div className="response-actions"><button className="outline-button" onClick={() => { setResponses(null); api.responses(form.id).then(({ responses: rows }) => setResponses(rows)).catch((cause: Error) => setError(cause.message)); }}>Refresh</button><a className="primary-button small" href={`/api/forms/${form.id}/export`} download>Export CSV ↓</a></div></div><p className="panel-lead">Each answer stays paired with the published question revision that collected it. Responses are private to this browser-bound workspace.</p>{responses === null ? <div className="response-empty" role="status">Loading responses…</div> : responses.length === 0 ? <div className="response-empty"><span>✳</span><h3>No answers yet.</h3><p>Publish the form and share its link to begin collecting responses.</p></div> : <div className="response-list">{responses.map((item, index) => <article className="response-card" key={item.id}><div className="response-card-head"><div><span className="response-number">RESPONSE {String(responses.length - index).padStart(2, '0')}</span><h3>{date(item.submittedAt)}</h3></div><span className="revision-tag">FORM REV {item.revision}</span></div><div className="response-answers">{item.schema.questions.filter((question: Question) => Object.hasOwn(item.answers, question.id)).map((question: Question) => <div key={question.id}><span>{question.label}</span><p>{item.answers[question.id]}</p></div>)}</div></article>)}</div>}</div>}
        </>}
    </div></div>;
}

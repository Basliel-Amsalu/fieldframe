import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Questions, isVisible } from './Questions';
import type { Draft } from './types';

export function PublicForm({ token, onHome }: { token: string; onHome: () => void }) {
  const [form, setForm] = useState<(Draft & { revision: number }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attempted, setAttempted] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const requestKey = useRef(crypto.randomUUID());

  useEffect(() => {
    let active = true;
    api.publicForm(token).then(({ form: next }) => { if (active) { setForm(next); setLoading(false); } }).catch((cause: Error) => { if (active) { setError(cause.message); setLoading(false); } });
    return () => { active = false; };
  }, [token]);

  function answer(id: string, value: string) {
    if (!form) return;
    const next = { ...answers, [id]: value };
    for (const question of form.questions) if (!isVisible(question, next)) delete next[question.id];
    setAnswers(next);
    setError('');
    requestKey.current = crypto.randomUUID();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form || sending) return;
    setAttempted(true);
    if (form.questions.some((question) => isVisible(question, answers) && question.required && !answers[question.id]?.trim())) {
      setError('Answer the required questions before submitting.');
      return;
    }
    setSending(true); setError('');
    try { await api.submit(token, form.revision, requestKey.current, answers); setSent(true); }
    catch (cause) { setError((cause as Error).message); }
    finally { setSending(false); }
  }

  return <div className="respond-page"><header className="respond-header"><button className="brand brand-button" onClick={onHome}><span className="brand-mark">F<span>.</span></span><span>fieldframe</span></button><span className="respond-header-note">A CONVERSATION, NOT A CHECKLIST</span></header>
    <main className="respond-main"><div className="respond-side"><span className="section-label">THE FORM</span><div className="side-line" /><p>Take your time.<br />Your answers matter.</p><div className="side-star">✳</div></div><div className="respond-content">
      {loading && <div className="status-panel" role="status">Opening the form…</div>}
      {!loading && !form && <div className="status-panel"><span className="section-label">UNAVAILABLE</span><h1>This form is closed.</h1><p>{error || 'The link may have expired or the owner unpublished it.'}</p><button className="secondary-button" onClick={onHome}>Back to Fieldframe</button></div>}
      {sent && <div className="thanks-panel" role="status"><div className="thanks-mark">✓</div><span className="section-label">RESPONSE RECEIVED</span><h1>Thank you for<br /><em>sharing.</em></h1><p>Your answer has been recorded. You can close this page now.</p><button className="secondary-button" onClick={onHome}>Explore Fieldframe</button></div>}
      {form && !sent && <form onSubmit={submit} noValidate><div className="respond-intro"><span className="section-label">OPEN FORM / REVISION {String(form.revision).padStart(2, '0')}</span><h1>{form.title}</h1>{form.description && <p>{form.description}</p>}<div className="respond-meta"><span>{form.questions.length} QUESTIONS</span><span>✳</span><span>YOUR PACE</span></div></div><Questions draft={form} answers={answers} onAnswer={answer} attempted={attempted} />{error && <p className="form-alert" role="alert">{error}</p>}<div className="respond-submit"><button className="primary-button" disabled={sending}>{sending ? 'Sending…' : 'Send response'} <span aria-hidden="true">↗</span></button><p>Portfolio demo. Please avoid personal or sensitive information.</p></div></form>}
    </div></main><footer className="respond-footer"><span>MADE WITH FIELD FRAME</span><span>✳</span><span>ASK WITH INTENTION</span></footer></div>;
}

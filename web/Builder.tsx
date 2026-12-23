import type { Draft, Question, QuestionKind } from './types';

function newQuestion(kind: QuestionKind): Question {
  return { id: crypto.randomUUID(), label: '', help: '', kind, required: true, options: kind === 'choice' ? ['Option one', 'Option two'] : [], showWhen: null };
}

export function Builder({ draft, onChange, disabled }: { draft: Draft; onChange: (next: Draft) => void; disabled: boolean }) {
  function changeQuestion(id: string, patch: Partial<Question>) {
    onChange({ ...draft, questions: draft.questions.map((question) => question.id === id ? { ...question, ...patch } : question) });
  }
  function changeKind(question: Question, kind: QuestionKind) {
    const questions = draft.questions.map((item) => item.id === question.id
      ? { ...item, kind, options: kind === 'choice' ? ['Option one', 'Option two'] : [], showWhen: item.showWhen }
      : kind !== 'choice' && item.showWhen?.questionId === question.id ? { ...item, showWhen: null } : item);
    onChange({ ...draft, questions });
  }
  function remove(id: string) {
    onChange({ ...draft, questions: draft.questions.filter((question) => question.id !== id).map((question) => question.showWhen?.questionId === id ? { ...question, showWhen: null } : question) });
  }
  function changeOption(question: Question, index: number, value: string) {
    const previous = question.options[index];
    const options = question.options.map((option, optionIndex) => optionIndex === index ? value : option);
    onChange({ ...draft, questions: draft.questions.map((item) => item.id === question.id ? { ...item, options } : item.showWhen?.questionId === question.id && item.showWhen.equals === previous ? { ...item, showWhen: value ? { questionId: question.id, equals: value } : null } : item) });
  }
  function removeOption(question: Question, index: number) {
    const removed = question.options[index];
    onChange({ ...draft, questions: draft.questions.map((item) => item.id === question.id ? { ...item, options: question.options.filter((_, optionIndex) => optionIndex !== index) } : item.showWhen?.questionId === question.id && item.showWhen.equals === removed ? { ...item, showWhen: null } : item) });
  }

  return <div className="builder-layout">
    <section className="editor-sheet" aria-label="Form editor">
      <div className="sheet-kicker">THE OPENING</div>
      <label className="field-block" htmlFor="form-title">Form title</label>
      <input id="form-title" className="title-input" value={draft.title} maxLength={100} onChange={(event) => onChange({ ...draft, title: event.target.value })} disabled={disabled} placeholder="Give this form a name" />
      <label className="field-block" htmlFor="form-description">Introduction <span className="optional">optional</span></label>
      <textarea id="form-description" value={draft.description} maxLength={600} rows={3} onChange={(event) => onChange({ ...draft, description: event.target.value })} disabled={disabled} placeholder="Tell people why you are asking" />
      <div className="section-rule"><span>QUESTIONS</span><span>{draft.questions.length} / 12</span></div>
      {draft.questions.map((question, index) => {
        const predecessors = draft.questions.slice(0, index).filter((item) => item.kind === 'choice');
        return <article className="builder-question" key={question.id}>
          <div className="builder-question-head"><span className="question-index">{String(index + 1).padStart(2, '0')}</span><span className="question-type">{question.kind === 'short' ? 'Short answer' : question.kind === 'long' ? 'Long answer' : 'Single choice'}</span><button className="text-button danger" type="button" onClick={() => remove(question.id)} disabled={disabled} aria-label={`Remove question ${index + 1}`}>Remove</button></div>
          <div className="editor-grid">
            <div><label htmlFor={`label-${question.id}`}>Question</label><input id={`label-${question.id}`} value={question.label} maxLength={160} onChange={(event) => changeQuestion(question.id, { label: event.target.value })} disabled={disabled} placeholder="What would you like to ask?" /></div>
            <div><label htmlFor={`kind-${question.id}`}>Answer type</label><select id={`kind-${question.id}`} value={question.kind} onChange={(event) => changeKind(question, event.target.value as QuestionKind)} disabled={disabled}><option value="short">Short answer</option><option value="long">Long answer</option><option value="choice">Single choice</option></select></div>
          </div>
          <label htmlFor={`help-${question.id}`}>Supporting hint <span className="optional">optional</span></label>
          <input id={`help-${question.id}`} value={question.help} maxLength={240} onChange={(event) => changeQuestion(question.id, { help: event.target.value })} disabled={disabled} placeholder="A little context helps" />
          {question.kind === 'choice' && <div className="option-editor"><div className="mini-label">OPTIONS</div>{question.options.map((option, optionIndex) => <div className="option-row" key={optionIndex}><span className="option-dot" aria-hidden="true" /><input aria-label={`Option ${optionIndex + 1} for question ${index + 1}`} value={option} maxLength={80} onChange={(event) => changeOption(question, optionIndex, event.target.value)} disabled={disabled} /><button type="button" className="icon-button" onClick={() => removeOption(question, optionIndex)} disabled={disabled || question.options.length <= 2} aria-label={`Remove option ${optionIndex + 1}`}>×</button></div>)}<button type="button" className="text-button" onClick={() => changeQuestion(question.id, { options: [...question.options, `Option ${question.options.length + 1}`] })} disabled={disabled || question.options.length >= 8}>+ Add option</button></div>}
          <div className="question-footer"><label className="checkline"><input type="checkbox" checked={question.required} onChange={(event) => changeQuestion(question.id, { required: event.target.checked })} disabled={disabled} /> Required</label>
            <label className="branch-control" htmlFor={`branch-${question.id}`}>Show when <select id={`branch-${question.id}`} value={question.showWhen ? JSON.stringify(question.showWhen) : ''} onChange={(event) => changeQuestion(question.id, { showWhen: event.target.value ? JSON.parse(event.target.value) as Question['showWhen'] : null })} disabled={disabled || predecessors.length === 0}><option value="">Always</option>{predecessors.flatMap((parent) => parent.options.filter(Boolean).map((option) => { const condition = { questionId: parent.id, equals: option }; return <option key={`${parent.id}-${option}`} value={JSON.stringify(condition)}>{parent.label || 'Earlier choice'} → {option}</option>; }))}</select></label>
          </div>
        </article>;
      })}
      <div className="add-question" role="group" aria-label="Add a question"><span>Add a question</span><div><button type="button" onClick={() => onChange({ ...draft, questions: [...draft.questions, newQuestion('short')] })} disabled={disabled || draft.questions.length >= 12}>+ Short</button><button type="button" onClick={() => onChange({ ...draft, questions: [...draft.questions, newQuestion('long')] })} disabled={disabled || draft.questions.length >= 12}>+ Long</button><button type="button" onClick={() => onChange({ ...draft, questions: [...draft.questions, newQuestion('choice')] })} disabled={disabled || draft.questions.length >= 12}>+ Choice</button></div></div>
    </section>
  </div>;
}

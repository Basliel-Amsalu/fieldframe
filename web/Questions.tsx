import type { Draft, Question } from './types';

export function isVisible(question: Question, answers: Record<string, string>) {
  return !question.showWhen || answers[question.showWhen.questionId] === question.showWhen.equals;
}

export function Questions({ draft, answers, onAnswer, attempted = false, preview = false }: {
  draft: Draft;
  answers: Record<string, string>;
  onAnswer: (id: string, value: string) => void;
  attempted?: boolean;
  preview?: boolean;
}) {
  return <div className="question-stack">
    {draft.questions.filter((question) => isVisible(question, answers)).map((question, index) => {
      const missing = attempted && question.required && !answers[question.id]?.trim();
      const inputId = `answer-${question.id}`;
      return <section className="answer-question" key={question.id}>
        <div className="answer-number">{String(index + 1).padStart(2, '0')} / {String(draft.questions.length).padStart(2, '0')}</div>
        <label htmlFor={inputId} className="answer-label">{question.label}{question.required && <><span className="required-mark" aria-hidden="true"> *</span><span className="sr-only"> required</span></>}</label>
        {question.help && <p className="question-help" id={`${inputId}-help`}>{question.help}</p>}
        {question.kind === 'long' ? <textarea id={inputId} value={answers[question.id] ?? ''} onChange={(event) => onAnswer(question.id, event.target.value)} maxLength={2000} rows={5} aria-invalid={missing} aria-describedby={question.help ? `${inputId}-help` : undefined} placeholder="Write your answer" />
          : question.kind === 'choice' ? <select id={inputId} value={answers[question.id] ?? ''} onChange={(event) => onAnswer(question.id, event.target.value)} aria-invalid={missing} aria-describedby={question.help ? `${inputId}-help` : undefined}>
            <option value="">Choose an option</option>
            {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
            : <input id={inputId} value={answers[question.id] ?? ''} onChange={(event) => onAnswer(question.id, event.target.value)} maxLength={240} aria-invalid={missing} aria-describedby={question.help ? `${inputId}-help` : undefined} placeholder="Your answer" />}
        {missing && <p className="field-error" role="alert">This question is required.</p>}
      </section>;
    })}
    {draft.questions.length === 0 && <p className="muted">Add a question to see the respondent view.</p>}
    {preview && draft.questions.length > 0 && <p className="preview-note">Preview only — responses are not saved here.</p>}
  </div>;
}

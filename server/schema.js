const idPattern = /^[a-zA-Z0-9_-]{6,64}$/;
const kinds = new Set(['short', 'long', 'choice']);

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function cleanText(value, max, label, { allowEmpty = false } = {}) {
  if (typeof value !== 'string') throw new InputError(`${label} must be text.`);
  const text = value.trim();
  if ((!allowEmpty && !text) || text.length > max) throw new InputError(`${label} must be ${allowEmpty ? 'at most' : 'between 1 and'} ${max} characters.`);
  return text;
}

export function normalizeDraft(input, { publish = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Enter a valid form.');
  const title = cleanText(input.title, 100, 'Form title');
  const description = cleanText(input.description ?? '', 600, 'Description', { allowEmpty: true });
  if (!Array.isArray(input.questions) || input.questions.length > 12 || (publish && input.questions.length === 0)) {
    throw new InputError('A form needs 1–12 questions before publishing.');
  }
  const seen = new Set();
  const prior = new Map();
  const questions = input.questions.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.id !== 'string' || !idPattern.test(raw.id) || seen.has(raw.id)) {
      throw new InputError(`Question ${index + 1} needs a unique ID.`);
    }
    seen.add(raw.id);
    const label = cleanText(raw.label, 160, `Question ${index + 1} label`);
    const help = cleanText(raw.help ?? '', 240, `Question ${index + 1} help`, { allowEmpty: true });
    if (!kinds.has(raw.kind)) throw new InputError(`Question ${index + 1} has an unsupported type.`);
    const required = raw.required === true;
    let options = [];
    if (raw.kind === 'choice') {
      if (!Array.isArray(raw.options) || raw.options.length < 2 || raw.options.length > 8) throw new InputError(`Question ${index + 1} needs 2–8 options.`);
      options = raw.options.map((option) => cleanText(option, 80, `Question ${index + 1} option`));
      if (new Set(options.map((value) => value.toLocaleLowerCase())).size !== options.length) throw new InputError(`Question ${index + 1} has duplicate options.`);
    }
    let showWhen = null;
    if (raw.showWhen != null) {
      const parent = prior.get(raw.showWhen.questionId);
      if (!parent || parent.kind !== 'choice' || typeof raw.showWhen.equals !== 'string' || !parent.options.includes(raw.showWhen.equals)) {
        throw new InputError(`Question ${index + 1} must branch from an earlier choice and one of its options.`);
      }
      showWhen = { questionId: raw.showWhen.questionId, equals: raw.showWhen.equals };
    }
    const question = { id: raw.id, label, help, kind: raw.kind, required, options, showWhen };
    prior.set(raw.id, question);
    return question;
  });
  return { title, description, questions };
}

export function normalizeAnswers(schema, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Enter answers as a question map.');
  const answers = {};
  const known = new Set(schema.questions.map((question) => question.id));
  if (Object.keys(input).some((key) => !known.has(key))) throw new InputError('An answer refers to an unknown question.');
  for (const question of schema.questions) {
    const visible = !question.showWhen || answers[question.showWhen.questionId] === question.showWhen.equals;
    const raw = input[question.id];
    if (!visible) {
      if (raw !== undefined && raw !== null && raw !== '') throw new InputError(`Hidden question ${question.label} cannot be answered.`);
      continue;
    }
    if (raw === undefined || raw === null || raw === '') {
      if (question.required) throw new InputError(`${question.label} is required.`);
      continue;
    }
    if (typeof raw !== 'string') throw new InputError(`${question.label} must be text.`);
    const value = raw.trim();
    if (!value) {
      if (question.required) throw new InputError(`${question.label} is required.`);
      continue;
    }
    if (question.kind === 'choice' && !question.options.includes(value)) throw new InputError(`${question.label} needs one listed option.`);
    if (value.length > (question.kind === 'long' ? 2000 : question.kind === 'short' ? 240 : 80)) throw new InputError(`${question.label} is too long.`);
    answers[question.id] = value;
  }
  if (JSON.stringify(answers).length > 6000) throw new InputError('Response is too large.');
  return answers;
}

export function csvCell(value) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n');
  const safe = /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export type QuestionKind = 'short' | 'long' | 'choice';
export type Question = {
  id: string;
  label: string;
  help: string;
  kind: QuestionKind;
  required: boolean;
  options: string[];
  showWhen: { questionId: string; equals: string } | null;
};
export type Draft = { title: string; description: string; questions: Question[] };
export type Form = {
  id: string;
  draft: Draft;
  draftRev: number;
  publishedRev: number | null;
  shareToken: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  responseCount?: number;
};
export type ResponseItem = {
  id: string;
  revision: number;
  answers: Record<string, string>;
  schema: Draft;
  submittedAt: string;
};

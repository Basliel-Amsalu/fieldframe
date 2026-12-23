import type { Draft, Form, ResponseItem } from './types';

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

async function request<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch {
    throw new ApiError('The connection failed. Check your network and try again.', 0);
  }
  const payload = await response.json().catch(() => ({})) as { error?: string } & T;
  if (!response.ok) throw new ApiError(payload.error ?? 'The request failed. Please try again.', response.status);
  return payload;
}

export const api = {
  workspace: () => request<{ expiresAt: string }>('/api/workspace'),
  forms: () => request<{ forms: Form[]; expiresAt: string }>('/api/forms'),
  create: (title: string) => request<{ form: Form }>('/api/forms', 'POST', { title }),
  form: (id: string) => request<{ form: Form }>(`/api/forms/${id}`),
  save: (id: string, draftRev: number, draft: Draft) => request<{ form: Form }>(`/api/forms/${id}`, 'PUT', { draftRev, draft }),
  publish: (id: string, draftRev: number) => request<{ form: Form }>(`/api/forms/${id}/publish`, 'POST', { draftRev }),
  unpublish: (id: string) => request<{ form: Form }>(`/api/forms/${id}/unpublish`, 'POST', {}),
  archive: (id: string) => request<{ form: Form }>(`/api/forms/${id}/archive`, 'POST', {}),
  restore: (id: string) => request<{ form: Form }>(`/api/forms/${id}/restore`, 'POST', {}),
  responses: (id: string) => request<{ responses: ResponseItem[] }>(`/api/forms/${id}/responses`),
  publicForm: (token: string) => request<{ form: Draft & { revision: number } }>(`/api/public/${token}`),
  submit: (token: string, revision: number, requestKey: string, answers: Record<string, string>) => request<{ accepted: boolean; responseId: string; duplicate: boolean }>(`/api/public/${token}/responses`, 'POST', { revision, requestKey, answers }),
};

PRAGMA foreign_keys = ON;

CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX workspaces_expiry ON workspaces(expires_at);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_workspace ON sessions(workspace_id);

CREATE TABLE forms (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  draft_json TEXT NOT NULL,
  draft_rev INTEGER NOT NULL DEFAULT 1,
  published_rev INTEGER,
  share_token TEXT NOT NULL UNIQUE,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX forms_workspace ON forms(workspace_id, updated_at DESC);

CREATE TABLE form_versions (
  form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  schema_json TEXT NOT NULL,
  published_at TEXT NOT NULL,
  PRIMARY KEY (form_id, revision)
);

CREATE TABLE responses (
  id TEXT PRIMARY KEY,
  form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  request_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  answers_json TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  UNIQUE (form_id, request_key),
  FOREIGN KEY (form_id, revision) REFERENCES form_versions(form_id, revision)
);
CREATE INDEX responses_form ON responses(form_id, submitted_at DESC);

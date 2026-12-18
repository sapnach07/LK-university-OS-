-- LK University OS — Schéma Cloudflare D1 (SQLite distribué)
-- Conçu pour rester dans le quota gratuit Cloudflare D1 lorsque l'utilisateur connectera son compte.

CREATE TABLE IF NOT EXISTS lk_snapshots (
  namespace TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  checksum TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lk_sync_operations (
  id TEXT PRIMARY KEY,
  namespace TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
  payload_json TEXT,
  client_timestamp TEXT NOT NULL,
  server_timestamp TEXT NOT NULL,
  device_id TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sync_ops_ns_time
  ON lk_sync_operations (namespace, server_timestamp);

CREATE TABLE IF NOT EXISTS lk_documents_meta (
  id TEXT PRIMARY KEY,
  namespace TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

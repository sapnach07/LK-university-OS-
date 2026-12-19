-- LK University OS — Schéma Cloudflare D1 (SQLite distribué)
-- Conçu pour rester dans les quotas gratuits Cloudflare D1 et isoler chaque utilisateur.
-- Aucun fichier binaire (PDF, image, audio) n'est stocké dans D1 : ils résident dans R2.

PRAGMA foreign_keys = ON;

-- 1. Comptes utilisateurs (authentification réelle, mot de passe haché PBKDF2-HMAC-SHA256)
CREATE TABLE IF NOT EXISTS lk_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL DEFAULT 100000,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email
  ON lk_users (email);

-- 2. Sessions révocables (seul le SHA-256 du jeton opaque est stocké côté serveur)
CREATE TABLE IF NOT EXISTS lk_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  FOREIGN KEY (user_id) REFERENCES lk_users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_device
  ON lk_sessions (user_id, device_id);

-- 3. Appareils enregistrés (Android APK, Windows Web, etc.)
CREATE TABLE IF NOT EXISTS lk_devices (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'unknown',
  last_seen_at TEXT NOT NULL,
  last_synced_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id) REFERENCES lk_users(id) ON DELETE CASCADE
);

-- 4. Snapshots structurés (données universitaires JSON uniquement — zéro média binaire)
CREATE TABLE IF NOT EXISTS lk_snapshots (
  user_id TEXT NOT NULL,
  namespace TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  checksum TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (user_id, namespace),
  FOREIGN KEY (user_id) REFERENCES lk_users(id) ON DELETE CASCADE
);

-- 5. Journal idempotent des opérations (évite doublons et pertes en cas de reprise)
CREATE TABLE IF NOT EXISTS lk_sync_operations (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  namespace TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
  payload_json TEXT,
  client_timestamp TEXT NOT NULL,
  server_timestamp TEXT NOT NULL,
  device_id TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id) REFERENCES lk_users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sync_ops_user_ns_time
  ON lk_sync_operations (user_id, namespace, server_timestamp DESC);

-- 6. Métadonnées des fichiers binaires stockés dans Cloudflare R2 (avec SHA-256 et tombstones)
CREATE TABLE IF NOT EXISTS lk_documents_meta (
  user_id TEXT NOT NULL,
  namespace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
  version INTEGER NOT NULL DEFAULT 1,
  device_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, namespace, id),
  FOREIGN KEY (user_id) REFERENCES lk_users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_docs_meta_user_ns_status
  ON lk_documents_meta (user_id, namespace, status, updated_at DESC);

-- 7. Historique serveur des synchronisations (observabilité et suivi des quotas)
CREATE TABLE IF NOT EXISTS lk_sync_audit (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  namespace TEXT NOT NULL,
  device_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('push', 'pull', 'file_upload', 'file_download', 'file_delete', 'conflict')),
  status TEXT NOT NULL CHECK (status IN ('succes', 'echec', 'conflit')),
  items_count INTEGER NOT NULL DEFAULT 0,
  files_count INTEGER NOT NULL DEFAULT 0,
  bytes_transferred INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES lk_users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sync_audit_user_ns_time
  ON lk_sync_audit (user_id, namespace, created_at DESC);

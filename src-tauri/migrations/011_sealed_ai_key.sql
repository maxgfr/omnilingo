ALTER TABLE settings ADD COLUMN ai_api_key_pqbox BLOB;
ALTER TABLE settings ADD COLUMN ai_secret_id TEXT NOT NULL DEFAULT '';
INSERT OR REPLACE INTO schema_version (version) VALUES (11);

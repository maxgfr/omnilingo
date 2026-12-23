-- Settings filled in this model for Codex, which was never told about it and used its own.
UPDATE settings SET ai_model = '' WHERE ai_provider = 'codex' AND ai_model = 'codex-mini-latest';
INSERT OR REPLACE INTO schema_version (version) VALUES (12);

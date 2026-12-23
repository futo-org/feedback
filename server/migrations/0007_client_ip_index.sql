CREATE INDEX IF NOT EXISTS feedback_client_ip_idx ON feedback (client_ip, seq, update_seq, status, close_reason, project, category, kind) WHERE deleted_at IS NULL AND client_ip IS NOT NULL;

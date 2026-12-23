export const searchIndexSql = `
  INSERT OR REPLACE INTO feedback_search (rowid, title, description, project, kind, category, status, close_reason)
  SELECT seq, title, description, hex(project), hex(kind), hex(category), hex(status), hex(close_reason)
  FROM feedback
  WHERE deleted_at IS NULL`;

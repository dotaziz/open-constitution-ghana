ALTER TABLE suggestions ADD COLUMN submission_key TEXT;
CREATE UNIQUE INDEX suggestions_by_submission_key ON suggestions (submission_key);
CREATE INDEX suggestions_review_cursor ON suggestions (status, created_at, id);

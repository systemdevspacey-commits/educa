CREATE TABLE IF NOT EXISTS portal_exams (
 id text PRIMARY KEY, owner text NOT NULL REFERENCES members(user_id),
 title text NOT NULL, description text NOT NULL DEFAULT '', questions jsonb NOT NULL,
 passing_score integer CHECK(passing_score BETWEEN 0 AND 100), published boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS portal_exam_attempts (
 id text PRIMARY KEY, exam_id text NOT NULL REFERENCES portal_exams(id), user_id text NOT NULL REFERENCES members(user_id),
 snapshot jsonb NOT NULL, answers jsonb NOT NULL DEFAULT '{}', score integer, eligible boolean NOT NULL DEFAULT false,
 started_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), submitted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS portal_open_attempt ON portal_exam_attempts(user_id,exam_id) WHERE submitted_at IS NULL;
CREATE INDEX IF NOT EXISTS portal_attempt_user ON portal_exam_attempts(user_id,submitted_at);
CREATE TABLE IF NOT EXISTS portal_certificate_requests (
 id text PRIMARY KEY, exam_id text NOT NULL REFERENCES portal_exams(id), user_id text NOT NULL REFERENCES members(user_id),
 attempt_id text NOT NULL REFERENCES portal_exam_attempts(id),
 requested_at timestamptz NOT NULL DEFAULT now(), issued_at timestamptz, issued_by text REFERENCES members(user_id),
 participant_name text, issue_date date, pdf bytea,
 UNIQUE(exam_id,user_id),
 CHECK((issued_at IS NULL AND pdf IS NULL) OR (issued_at IS NOT NULL AND pdf IS NOT NULL AND participant_name IS NOT NULL AND issue_date IS NOT NULL AND issued_by IS NOT NULL))
);

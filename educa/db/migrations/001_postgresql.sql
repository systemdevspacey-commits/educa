CREATE TABLE IF NOT EXISTS members (
  email text PRIMARY KEY, user_id text UNIQUE NOT NULL, name text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','teacher','student')),
  active integer NOT NULL DEFAULT 1 CHECK(active IN (0,1)), password_hash text,
  phone text NOT NULL DEFAULT '', bio text NOT NULL DEFAULT '',
  created_by text, created_at text NOT NULL, last_login text,
  must_change_password integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS courses (id text PRIMARY KEY, owner text NOT NULL, data text NOT NULL);
CREATE TABLE IF NOT EXISTS progress (user_id text NOT NULL, course_id text NOT NULL, lesson_id text NOT NULL, completed_at text NOT NULL, PRIMARY KEY(user_id,course_id,lesson_id));
CREATE TABLE IF NOT EXISTS notes (user_id text NOT NULL, lesson_id text NOT NULL, content text NOT NULL, PRIMARY KEY(user_id,lesson_id));
CREATE TABLE IF NOT EXISTS submissions (id text PRIMARY KEY,user_id text NOT NULL,course_id text NOT NULL,assessment_id text NOT NULL,score integer NOT NULL,answers text NOT NULL,created_at text NOT NULL);
CREATE TABLE IF NOT EXISTS lives (id text PRIMARY KEY,course_id text NOT NULL,title text NOT NULL,starts_at text NOT NULL,duration integer NOT NULL,url text NOT NULL,owner text NOT NULL);
CREATE TABLE IF NOT EXISTS assets (id text PRIMARY KEY,course_id text NOT NULL,name text NOT NULL,mime text NOT NULL,size integer NOT NULL,content bytea);
CREATE TABLE IF NOT EXISTS enrollments (user_id text NOT NULL,course_id text NOT NULL,created_at text NOT NULL,PRIMARY KEY(user_id,course_id));
CREATE TABLE IF NOT EXISTS favorites (user_id text NOT NULL,course_id text NOT NULL,PRIMARY KEY(user_id,course_id));
CREATE TABLE IF NOT EXISTS study_tasks (id text PRIMARY KEY,user_id text NOT NULL,course_id text,title text NOT NULL,due_date text NOT NULL,minutes integer NOT NULL,done integer NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS discussions (id text PRIMARY KEY,course_id text NOT NULL,user_id text NOT NULL,name text NOT NULL,role text NOT NULL,content text NOT NULL,parent_id text,resolved integer NOT NULL DEFAULT 0,created_at text NOT NULL);
CREATE TABLE IF NOT EXISTS exam_attempts (id text PRIMARY KEY,user_id text NOT NULL,course_id text NOT NULL,assessment_id text NOT NULL,snapshot text NOT NULL,started_at text NOT NULL,deadline text,submitted integer NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_attempt ON exam_attempts(user_id,course_id,assessment_id) WHERE submitted=0;
CREATE TABLE IF NOT EXISTS sessions (token_hash text PRIMARY KEY,user_id text NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS invitations (
  id text PRIMARY KEY, code_hash text UNIQUE NOT NULL, code_hint text NOT NULL,
  label text NOT NULL, role text NOT NULL CHECK(role IN ('admin','teacher','student')),
  email text, created_by text REFERENCES members(user_id), course_id text REFERENCES courses(id),
  max_uses integer NOT NULL CHECK(max_uses BETWEEN 1 AND 500), uses integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL, revoked boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS invitation_uses (id text PRIMARY KEY,invitation_id text NOT NULL REFERENCES invitations(id),user_id text NOT NULL REFERENCES members(user_id),used_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS teacher_students (teacher_id text NOT NULL REFERENCES members(user_id),student_id text NOT NULL REFERENCES members(user_id),PRIMARY KEY(teacher_id,student_id));
CREATE TABLE IF NOT EXISTS audit_log (id text PRIMARY KEY,actor_id text,actor_name text NOT NULL,action text NOT NULL,target text NOT NULL,detail text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS auth_limits (key text PRIMARY KEY,attempts integer NOT NULL,window_start timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS password_resets (id text PRIMARY KEY,token_hash text UNIQUE NOT NULL,user_id text NOT NULL REFERENCES members(user_id),expires_at timestamptz NOT NULL,used boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS members_role ON members(role);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS invites_creator ON invitations(created_by);
CREATE INDEX IF NOT EXISTS progress_course ON progress(course_id,user_id);
CREATE INDEX IF NOT EXISTS audit_created ON audit_log(created_at DESC);

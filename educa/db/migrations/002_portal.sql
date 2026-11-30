CREATE TABLE IF NOT EXISTS portal_materials (
 id text PRIMARY KEY, title text NOT NULL, description text NOT NULL DEFAULT '',
 category text NOT NULL CHECK(category IN ('referencial','recursos','atividades','apostila','mural')),
 resource text NOT NULL DEFAULT '', name text NOT NULL, size integer NOT NULL,
 content bytea NOT NULL, owner text NOT NULL REFERENCES members(user_id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS portal_reading (
 user_id text NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
 material_id text NOT NULL REFERENCES portal_materials(id) ON DELETE CASCADE,
 page integer NOT NULL DEFAULT 1 CHECK(page>0), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,material_id)
);
CREATE TABLE IF NOT EXISTS portal_positions (
 user_id text PRIMARY KEY REFERENCES members(user_id) ON DELETE CASCADE,
 section text NOT NULL, material_id text REFERENCES portal_materials(id) ON DELETE SET NULL,
 page integer NOT NULL DEFAULT 1 CHECK(page>0), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS portal_posts (
 id text PRIMARY KEY, channel text NOT NULL CHECK(channel IN ('forum','mural')),
 user_id text NOT NULL REFERENCES members(user_id), content text NOT NULL,
 parent_id text REFERENCES portal_posts(id) ON DELETE CASCADE,
 material_id text REFERENCES portal_materials(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal_posts_channel ON portal_posts(channel,created_at);

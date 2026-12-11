CREATE TABLE users (
    id            SERIAL PRIMARY KEY,
    login         VARCHAR(100) NOT NULL UNIQUE,
    email         VARCHAR(254) NOT NULL,
    password_hash TEXT NOT NULL,
    recovery_hash TEXT,
    role          VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'employer', 'admin')),
    profile       JSONB NOT NULL DEFAULT '{}',
    last_decision JSONB,
    blocked_at    TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX users_email_lower ON users (lower(email));

CREATE TABLE sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);

CREATE TABLE cvs (
    id           BIGSERIAL PRIMARY KEY,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slug         TEXT NOT NULL,
    name         VARCHAR(200) NOT NULL,
    position     VARCHAR(200) NOT NULL DEFAULT '',
    skills       TEXT NOT NULL DEFAULT '',
    description  TEXT NOT NULL DEFAULT '',
    raw_text     TEXT NOT NULL DEFAULT '',
    industry     VARCHAR(80) NOT NULL DEFAULT '',
    summary      TEXT NOT NULL DEFAULT '',
    experience   TEXT NOT NULL DEFAULT '',
    education    TEXT NOT NULL DEFAULT '',
    languages    TEXT NOT NULL DEFAULT '',
    certificates TEXT NOT NULL DEFAULT '',
    is_active    BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, slug)
);

CREATE TABLE notes (
    id         BIGSERIAL PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slug       TEXT NOT NULL,
    title      TEXT NOT NULL DEFAULT '',
    text       TEXT NOT NULL,
    pinned     BOOLEAN NOT NULL DEFAULT FALSE,
    archived   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, slug)
);

CREATE TABLE job_offers (
    id              SERIAL PRIMARY KEY,
    slug            TEXT NOT NULL UNIQUE,
    title           VARCHAR(200) NOT NULL,
    company         VARCHAR(200) NOT NULL,
    category        VARCHAR(80) NOT NULL DEFAULT '',
    industry        VARCHAR(80) NOT NULL DEFAULT '',
    tags            TEXT[] NOT NULL DEFAULT '{}',
    requirements    TEXT[] NOT NULL DEFAULT '{}',
    nice            TEXT[] NOT NULL DEFAULT '{}',
    location        TEXT NOT NULL DEFAULT '',
    salary          TEXT NOT NULL DEFAULT '',
    employment_type TEXT NOT NULL DEFAULT '',
    level           TEXT NOT NULL DEFAULT '',
    posted_on       DATE,
    description     TEXT NOT NULL DEFAULT '',
    owner_id        INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE matches (
    id         BIGSERIAL PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id     INTEGER NOT NULL REFERENCES job_offers(id) ON DELETE CASCADE,
    score      INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
    matched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    employer_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (employer_status IN ('pending', 'accepted', 'rejected')),
    UNIQUE (user_id, job_id)
);

CREATE TABLE rejects (
    id          BIGSERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id      INTEGER NOT NULL REFERENCES job_offers(id) ON DELETE CASCADE,
    rejected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, job_id)
);

CREATE INDEX idx_cvs_user_id ON cvs(user_id);
CREATE INDEX idx_notes_user_id ON notes(user_id);
CREATE INDEX idx_matches_user_id ON matches(user_id);
CREATE INDEX idx_matches_job_id ON matches(job_id);
CREATE INDEX idx_rejects_user_id ON rejects(user_id);
CREATE INDEX idx_rejects_job_id ON rejects(job_id);
CREATE INDEX idx_job_offers_owner ON job_offers(owner_id);

CREATE TABLE reports (
    id          BIGSERIAL PRIMARY KEY,
    reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category    VARCHAR(20) NOT NULL CHECK (category IN ('account', 'offer', 'other')),
    target      TEXT NOT NULL DEFAULT '',
    body        TEXT NOT NULL,
    status      VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'progress', 'closed')),
    reply       TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reports_reporter ON reports(reporter_id, created_at DESC);

CREATE TABLE messages (
    id           BIGSERIAL PRIMARY KEY,
    sender_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body         TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (sender_id <> recipient_id)
);

CREATE INDEX idx_messages_sender ON messages(sender_id, created_at DESC);
CREATE INDEX idx_messages_recipient ON messages(recipient_id, created_at DESC);

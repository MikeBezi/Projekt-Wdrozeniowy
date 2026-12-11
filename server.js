const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {loadProjectEnv} = require('./lib/env');
const db = require('./lib/db');
const {hashPassword, verifyPassword, recoveryCode, strongPassword, DUMMY_HASH} = require('./lib/password');
const {matchInfo, decision, jobIndustry} = require('./lib/match');
const {detectUpload} = require('./lib/sniff');
const {extractText} = require('./lib/extract');
const {createLimiter} = require('./lib/limit');

const root = __dirname;
loadProjectEnv(root);
db.initPool();

const PORT = Number(process.env.PORT || 3001);
const SLUG = /^[A-Za-z0-9._-]{1,80}$/;
const allowAuth = createLimiter({windowMs: 10 * 60 * 1000, max: 30});
const allowExtract = createLimiter({windowMs: 60 * 1000, max: 10});
const REPORT_LIMIT = 20;
const REPORT_CATEGORIES = new Set(['account', 'offer', 'other']);
const REPORT_STATUSES = new Set(['open', 'progress', 'closed']);
const BLOCKED_MESSAGE = 'To konto jest zablokowane.';
const REPORT_DAY = `(date_trunc('day', now() AT TIME ZONE 'Europe/Warsaw') AT TIME ZONE 'Europe/Warsaw')`;

function sendText(res, code, data, type = 'text/plain; charset=utf-8', headers = {}) {
  res.writeHead(code, {'Content-Type': type, ...headers});
  res.end(data);
}

function sendJson(res, code, payload, headers = {}) {
  sendText(res, code, JSON.stringify(payload), 'application/json; charset=utf-8', headers);
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function clip(value, max) {
  return String(value ?? '').slice(0, max);
}

function iso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function validEmail(value) {
  return /^[^\s@]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(value) && value.length <= 254;
}

function validLogin(login) {
  return typeof login === 'string' && login.length >= 3 && login.length <= 100 && !/[\s\u0000-\u001f]/.test(login);
}

function clientIp(req) {
  return req.socket.remoteAddress || 'local';
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    try { out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim()); }
    catch { out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim(); }
  }
  return out;
}

function sessionCookie(token) {
  return `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`;
}

function clearCookie() {
  return 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0';
}

function readBuffer(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        finish(reject, fail(413, 'Za duże żądanie.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => finish(resolve, Buffer.concat(chunks)));
    req.on('error', error => finish(reject, error));
  });
}

async function readJson(req, limit) {
  const buffer = await readBuffer(req, limit);
  if (!buffer.length) return {};
  try { return JSON.parse(buffer.toString('utf8')); }
  catch { throw fail(400, 'Niepoprawny JSON.'); }
}

function publicFile(urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath); } catch { return null; }
  rel = rel.replace(/\\/g, '/');
  if (rel === '/') rel = '/index.html';
  const allowed = rel === '/index.html' || rel === '/script.js' || rel === '/lib/match.js'
    || /^\/css\/[a-z0-9-]+\.css$/i.test(rel)
    || /^\/docs\/[^/]+\.(md|txt)$/i.test(rel);
  if (!allowed) return null;
  const filePath = path.resolve(root, rel.slice(1));
  const fromRoot = path.relative(root, filePath);
  if (fromRoot.startsWith('..') || path.isAbsolute(fromRoot)) return null;
  return filePath;
}

function jobJson(row) {
  return {
    id: row.slug,
    title: row.title,
    company: row.company,
    category: row.category,
    industry: row.industry || jobIndustry(row),
    tags: row.tags || [],
    requirements: row.requirements || [],
    nice: row.nice || [],
    location: row.location || '',
    salary: row.salary || '',
    type: row.employment_type || '',
    level: row.level || '',
    date: row.posted_on || '',
    description: row.description || '',
    employerLogin: row.employer_login || '',
    employerName: row.employer_name || ''
  };
}

const JOB_FIELDS = `j.slug, j.title, j.company, j.category, j.industry, j.tags, j.requirements, j.nice,
  j.location, j.salary, j.employment_type, j.level, j.posted_on, j.description,
  owner.login AS employer_login, COALESCE(owner.profile->>'displayName', owner.login, '') AS employer_name`;
const JOB_FROM = `job_offers j LEFT JOIN users owner ON owner.id = j.owner_id`;

function cvJson(row) {
  return {
    id: row.slug,
    name: row.name,
    position: row.position,
    skills: row.skills,
    description: row.description,
    rawText: row.raw_text,
    industry: row.industry,
    summary: row.summary,
    experience: row.experience,
    education: row.education,
    languages: row.languages,
    certificates: row.certificates,
    updatedAt: iso(row.updated_at)
  };
}

function noteJson(row) {
  return {
    id: row.slug,
    title: row.title,
    text: row.text,
    pinned: row.pinned,
    archived: row.archived,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function publicUser(row) {
  return {login: row.login, email: row.email, role: row.role || 'user', createdAt: iso(row.created_at)};
}

function emptyProfile(email, displayName, login) {
  return {
    displayName: displayName || login,
    email,
    position: '',
    location: '',
    about: '',
    experience: '',
    education: '',
    skills: '',
    photo: ''
  };
}

async function requireUser(req) {
  const token = cookies(req).sid;
  if (!token) throw fail(401, 'Wymagane logowanie.');
  const {rows} = await db.query(
    `SELECT u.id, u.login, u.email, u.password_hash, u.recovery_hash, u.role, u.profile, u.last_decision, u.blocked_at, u.created_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token]
  );
  if (!rows[0]) throw fail(401, 'Sesja wygasła. Zaloguj się ponownie.');
  if (rows[0].blocked_at) {
    await db.query('DELETE FROM sessions WHERE token = $1', [token]);
    throw fail(403, BLOCKED_MESSAGE);
  }
  rows[0].token = token;
  return rows[0];
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, NOW() + interval '7 days')`,
    [token, userId]
  );
  return token;
}

async function loadBundle(user) {
  const [jobs, cvs, notes, matches, rejects] = await Promise.all([
    db.query(`SELECT ${JOB_FIELDS} FROM ${JOB_FROM} ORDER BY j.posted_on DESC NULLS LAST, j.title`),
    db.query(`SELECT slug, name, position, skills, description, raw_text, industry, summary, experience,
                     education, languages, certificates, is_active, updated_at
              FROM cvs WHERE user_id = $1 ORDER BY updated_at DESC`, [user.id]),
    db.query(`SELECT slug, title, text, pinned, archived, created_at, updated_at
              FROM notes WHERE user_id = $1 ORDER BY updated_at DESC`, [user.id]),
    db.query(`SELECT m.score, m.matched_at, m.employer_status, ${JOB_FIELDS}
              FROM matches m JOIN job_offers j ON j.id = m.job_id
              LEFT JOIN users owner ON owner.id = j.owner_id
              WHERE m.user_id = $1 ORDER BY m.matched_at DESC`, [user.id]),
    db.query(`SELECT j.slug FROM rejects r JOIN job_offers j ON j.id = r.job_id
              WHERE r.user_id = $1 ORDER BY r.rejected_at DESC`, [user.id])
  ]);
  const active = cvs.rows.find(row => row.is_active) || cvs.rows[0];
  return {
    user: publicUser(user),
    jobs: jobs.rows.map(jobJson),
    data: {
      profile: user.profile || emptyProfile(user.email, '', user.login),
      cvs: cvs.rows.map(cvJson),
      activeCvId: active ? active.slug : null,
      notes: notes.rows.map(noteJson),
      matches: matches.rows.map(row => ({...jobJson(row), match: row.score, matchedAt: iso(row.matched_at), status: row.employer_status || 'pending'})),
      rejected: rejects.rows.map(row => row.slug),
      lastDecision: user.last_decision || null,
      createdAt: iso(user.created_at)
    }
  };
}

function cleanProfile(input, fallbackEmail) {
  const source = input && typeof input === 'object' ? input : {};
  const profile = {
    displayName: clip(source.displayName, 120),
    email: clip(source.email, 254).trim().toLowerCase() || fallbackEmail,
    position: clip(source.position, 200),
    location: clip(source.location, 200),
    about: clip(source.about, 4000),
    experience: clip(source.experience, 8000),
    education: clip(source.education, 4000),
    skills: clip(source.skills, 4000),
    photo: ''
  };
  const photo = String(source.photo || '');
  if (/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(photo) && photo.length <= 1400000) profile.photo = photo;
  return profile;
}

function cleanCv(input) {
  if (!input || !SLUG.test(String(input.id || ''))) return null;
  return {
    slug: String(input.id),
    name: clip(input.name || 'CV', 200) || 'CV',
    position: clip(input.position, 200),
    skills: clip(input.skills, 8000),
    description: clip(input.description, 8000),
    rawText: clip(input.rawText, 200000),
    industry: clip(input.industry, 80),
    summary: clip(input.summary, 8000),
    experience: clip(input.experience, 20000),
    education: clip(input.education, 8000),
    languages: clip(input.languages, 2000),
    certificates: clip(input.certificates, 4000)
  };
}

function cleanNote(input) {
  if (!input || !SLUG.test(String(input.id || ''))) return null;
  const text = clip(input.text, 20000).trim();
  if (!text) return null;
  return {
    slug: String(input.id),
    title: clip(input.title, 200),
    text,
    pinned: Boolean(input.pinned),
    archived: Boolean(input.archived),
    createdAt: iso(input.createdAt),
    updatedAt: iso(input.updatedAt)
  };
}

async function saveState(user, body) {
  const warnings = [];
  const profile = cleanProfile(body.profile, user.email);
  if (!validEmail(profile.email)) throw fail(400, 'Podaj poprawny adres e-mail.');
  const cvs = (Array.isArray(body.cvs) ? body.cvs : []).slice(0, 30).map(cleanCv).filter(Boolean);
  const notes = (Array.isArray(body.notes) ? body.notes : []).slice(0, 200).map(cleanNote).filter(Boolean);
  const activeCvId = cvs.some(cv => cv.slug === body.activeCvId) ? body.activeCvId : (cvs[0]?.slug || null);
  const active = cvs.find(cv => cv.slug === activeCvId) || null;
  const cvForMatch = active ? {rawText: active.rawText, industry: active.industry, position: active.position} : null;
  const {rows: jobRows} = await db.query(
    `SELECT id, slug, title, company, category, industry, tags, requirements, nice, location, salary,
            employment_type, level, posted_on, description
     FROM job_offers`
  );
  const bySlug = new Map(jobRows.map(row => [row.slug, row]));
  const {rows: owned} = await db.query(
    `SELECT j.slug FROM matches m JOIN job_offers j ON j.id = m.job_id WHERE m.user_id = $1`,
    [user.id]
  );
  const existing = new Set(owned.map(row => row.slug));
  const matchRows = [];
  const seenMatches = new Set();
  for (const item of (Array.isArray(body.matches) ? body.matches : [])) {
    const slug = item && String(item.id || '');
    if (!SLUG.test(slug) || seenMatches.has(slug) || !bySlug.has(slug)) continue;
    seenMatches.add(slug);
    const view = jobJson(bySlug.get(slug));
    const verdict = decision(cvForMatch, view);
    if (!existing.has(slug) && !verdict.ok) {
      warnings.push(verdict.reason);
      continue;
    }
    matchRows.push({
      jobId: bySlug.get(slug).id,
      score: matchInfo(view, cvForMatch).score,
      matchedAt: iso(item.matchedAt)
    });
  }
  const rejected = [];
  const seenRejected = new Set();
  for (const slug of (Array.isArray(body.rejected) ? body.rejected : [])) {
    const id = String(slug || '');
    if (!SLUG.test(id) || seenRejected.has(id) || !bySlug.has(id)) continue;
    if (matchRows.some(row => bySlug.get(id).id === row.jobId)) continue;
    seenRejected.add(id);
    rejected.push(bySlug.get(id).id);
  }
  const lastDecision = body.lastDecision && SLUG.test(String(body.lastDecision.id || ''))
    ? {id: String(body.lastDecision.id), kind: body.lastDecision.kind === 'like' ? 'like' : 'reject'}
    : null;

  try {
    await db.withTransaction(async client => {
      await client.query('UPDATE users SET email = $2, profile = $3::jsonb, last_decision = $4::jsonb WHERE id = $1', [user.id, profile.email, JSON.stringify(profile), lastDecision ? JSON.stringify(lastDecision) : null]);
      // Pusta lista bez cvsLoaded to stara karta, która nie widziała CV z bazy. Nie kasujemy go.
      const replaceCvs = body.cvsLoaded === true || cvs.length > 0;
      if (replaceCvs && !cvs.length) await client.query('DELETE FROM cvs WHERE user_id = $1', [user.id]);
      else if (replaceCvs) await client.query('DELETE FROM cvs WHERE user_id = $1 AND NOT (slug = ANY($2::text[]))', [user.id, cvs.map(cv => cv.slug)]);
      for (const cv of cvs) {
        await client.query(
          `INSERT INTO cvs (user_id, slug, name, position, skills, description, raw_text, industry, summary, experience, education, languages, certificates, is_active, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, NOW())
           ON CONFLICT (user_id, slug) DO UPDATE SET
             name = EXCLUDED.name, position = EXCLUDED.position, skills = EXCLUDED.skills, description = EXCLUDED.description,
             raw_text = EXCLUDED.raw_text, industry = EXCLUDED.industry, summary = EXCLUDED.summary, experience = EXCLUDED.experience,
             education = EXCLUDED.education, languages = EXCLUDED.languages, certificates = EXCLUDED.certificates,
             is_active = EXCLUDED.is_active, updated_at = NOW()`,
          [user.id, cv.slug, cv.name, cv.position, cv.skills, cv.description, cv.rawText, cv.industry, cv.summary, cv.experience, cv.education, cv.languages, cv.certificates, cv.slug === activeCvId]
        );
      }
      if (!notes.length) await client.query('DELETE FROM notes WHERE user_id = $1', [user.id]);
      else await client.query('DELETE FROM notes WHERE user_id = $1 AND NOT (slug = ANY($2::text[]))', [user.id, notes.map(note => note.slug)]);
      for (const note of notes) {
        await client.query(
          `INSERT INTO notes (user_id, slug, title, text, pinned, archived, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6, COALESCE($7::timestamptz, NOW()), COALESCE($8::timestamptz, NOW()))
           ON CONFLICT (user_id, slug) DO UPDATE SET
             title = EXCLUDED.title, text = EXCLUDED.text, pinned = EXCLUDED.pinned, archived = EXCLUDED.archived, updated_at = NOW()`,
          [user.id, note.slug, note.title, note.text, note.pinned, note.archived, note.createdAt, note.updatedAt]
        );
      }
      if (!matchRows.length) await client.query('DELETE FROM matches WHERE user_id = $1', [user.id]);
      else await client.query('DELETE FROM matches WHERE user_id = $1 AND NOT (job_id = ANY($2::int[]))', [user.id, matchRows.map(row => row.jobId)]);
      for (const row of matchRows) {
        await client.query(
          `INSERT INTO matches (user_id, job_id, score, matched_at)
           VALUES ($1,$2,$3, COALESCE($4::timestamptz, NOW()))
           ON CONFLICT (user_id, job_id) DO UPDATE SET score = EXCLUDED.score`,
          [user.id, row.jobId, row.score, row.matchedAt]
        );
      }
      await client.query('DELETE FROM rejects WHERE user_id = $1', [user.id]);
      for (const jobId of rejected) {
        await client.query('INSERT INTO rejects (user_id, job_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [user.id, jobId]);
      }
    });
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'Ten e-mail jest już używany.');
    throw error;
  }
  const {rows} = await db.query(
    'SELECT id, login, email, role, profile, last_decision, created_at FROM users WHERE id = $1',
    [user.id]
  );
  const bundle = await loadBundle(rows[0]);
  return {matches: bundle.data.matches, rejected: bundle.data.rejected, warnings};
}

async function extractRoute(req, res, url) {
  if (!allowExtract(clientIp(req))) return sendText(res, 429, 'Za dużo importów CV. Odczekaj minutę.');
  try {
    await requireUser(req);
  } catch (error) {
    return sendText(res, error.status || 401, error.status === 503 ? error.message : 'Zaloguj się, aby wgrać CV.');
  }
  let buffer;
  try { buffer = await readBuffer(req, 10 * 1024 * 1024); }
  catch (error) { return sendText(res, error.status || 413, error.message || 'Plik przekracza 10 MB.'); }
  const name = (url.searchParams.get('name') || '').slice(0, 200);
  const kind = detectUpload(name, buffer);
  if (!kind) return sendText(res, 400, 'Zawartość pliku nie pasuje do rozszerzenia albo format jest nieobsługiwany.');
  try {
    const text = await extractText(kind, buffer);
    if (!String(text || '').trim()) return sendText(res, 422, 'Brak warstwy tekstowej. Dokument może być skanem.');
    sendJson(res, 200, {text});
  } catch (error) {
    console.error('CV extraction:', error.code || error.name || error.message);
    const missing = error.code === 'ERR_MODULE_NOT_FOUND' || error.code === 'MODULE_NOT_FOUND';
    sendText(res, missing ? 503 : 422, missing
      ? 'Brak bibliotek. Uruchom npm install w katalogu projektu.'
      : 'Nie można odczytać dokumentu. Sprawdź format lub zabezpieczenia pliku.');
  }
}

async function apiRoute(req, res, url) {
  const {pathname} = url;
  const method = req.method;
  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {version: 9, cvExtraction: true, database: await db.ping()});
  }
  if (method === 'POST' && pathname === '/extract-cv') return extractRoute(req, res, url);

  if (method === 'POST' && pathname === '/api/auth/register') {
    if (!allowAuth(clientIp(req))) throw fail(429, 'Za dużo prób. Odczekaj kilka minut.');
    const body = await readJson(req, 100000);
    const login = clip(body.login, 100).trim().toLowerCase();
    const email = clip(body.email, 254).trim().toLowerCase();
    const password = String(body.password || '');
    const displayName = clip(body.displayName, 120).trim();
    if (!validLogin(login)) throw fail(400, 'Login musi mieć od 3 do 100 znaków i nie może zawierać spacji.');
    if (!validEmail(email)) throw fail(400, 'Podaj poprawny adres e-mail, np. nazwa@domena.pl.');
    if (!strongPassword(password)) throw fail(400, 'Hasło nie spełnia wszystkich wymagań.');
    const code = recoveryCode();
    const role = body.role === 'employer' ? 'employer' : 'user';
    const profile = emptyProfile(email, displayName, login);
    let userId;
    try {
      const inserted = await db.query(
        `INSERT INTO users (login, email, password_hash, recovery_hash, role, profile)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb) RETURNING id, login, email, created_at`,
        [login, email, hashPassword(password), hashPassword(code), role, JSON.stringify(profile)]
      );
      userId = inserted.rows[0].id;
    } catch (error) {
      if (error.code === '23505' && String(error.constraint || '').includes('email')) throw fail(409, 'Ten e-mail jest już używany.');
      if (error.code === '23505') throw fail(409, 'Ten login jest już zajęty. Wybierz inny.');
      throw error;
    }
    const headers = {};
    if (body.autoLogin !== false) headers['Set-Cookie'] = sessionCookie(await createSession(userId));
    return sendJson(res, 201, {login, email, recoveryCode: code}, headers);
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    if (!allowAuth(clientIp(req))) throw fail(429, 'Za dużo prób. Odczekaj kilka minut.');
    const body = await readJson(req, 100000);
    const login = clip(body.login, 100).trim().toLowerCase();
    const password = String(body.password || '');
    const {rows} = await db.query('SELECT id, password_hash, blocked_at FROM users WHERE login = $1', [login]);
    if (!rows[0]) {
      verifyPassword(password, DUMMY_HASH);
      throw fail(401, 'Nie masz jeszcze konta. Przejdź do zakładki „Rejestracja”, aby je utworzyć.');
    }
    if (!verifyPassword(password, rows[0].password_hash)) throw fail(401, 'Nieprawidłowy login lub hasło.');
    if (rows[0].blocked_at) throw fail(403, BLOCKED_MESSAGE);
    await db.query('DELETE FROM sessions WHERE expires_at < NOW()');
    const token = await createSession(rows[0].id);
    return sendJson(res, 200, {login}, {'Set-Cookie': sessionCookie(token)});
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const token = cookies(req).sid;
    if (token) await db.query('DELETE FROM sessions WHERE token = $1', [token]);
    return sendJson(res, 200, {ok: true}, {'Set-Cookie': clearCookie()});
  }

  if (method === 'POST' && pathname === '/api/auth/recovery') {
    const user = await requireUser(req);
    const body = await readJson(req, 100000);
    if (!verifyPassword(String(body.password || ''), user.password_hash)) throw fail(400, 'Nieprawidłowe hasło.');
    const code = recoveryCode();
    await db.query('UPDATE users SET recovery_hash = $2 WHERE id = $1', [user.id, hashPassword(code)]);
    return sendJson(res, 200, {recoveryCode: code});
  }

  if (method === 'POST' && pathname === '/api/auth/recover') {
    if (!allowAuth(clientIp(req))) throw fail(429, 'Za dużo prób. Odczekaj kilka minut.');
    const body = await readJson(req, 100000);
    const email = clip(body.email, 254).trim().toLowerCase();
    const code = String(body.code || '').trim();
    const {rows} = await db.query('SELECT id, login, recovery_hash, blocked_at FROM users WHERE lower(email) = $1', [email]);
    const user = rows[0];
    const ok = Boolean(user && user.recovery_hash && verifyPassword(code, user.recovery_hash));
    if (!ok) {
      if (!user) verifyPassword(code, DUMMY_HASH);
      throw fail(400, 'Nie udało się potwierdzić konta. Sprawdź e-mail i kod odzyskiwania.');
    }
    if (user.blocked_at) throw fail(403, BLOCKED_MESSAGE);
    if (body.newPassword == null || body.newPassword === '') return sendJson(res, 200, {login: user.login});
    if (!strongPassword(String(body.newPassword))) throw fail(400, 'Nowe hasło nie spełnia wymagań.');
    const nextCode = recoveryCode();
    await db.query('UPDATE users SET password_hash = $2, recovery_hash = $3 WHERE id = $1', [user.id, hashPassword(body.newPassword), hashPassword(nextCode)]);
    await db.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
    return sendJson(res, 200, {login: user.login, recoveryCode: nextCode});
  }

  if (method === 'GET' && pathname === '/api/me') {
    return sendJson(res, 200, await loadBundle(await requireUser(req)));
  }

  if (method === 'GET' && pathname === '/api/jobs') {
    await requireUser(req);
    const {rows} = await db.query(`SELECT ${JOB_FIELDS} FROM ${JOB_FROM} ORDER BY j.posted_on DESC NULLS LAST, j.title`);
    return sendJson(res, 200, {jobs: rows.map(jobJson)});
  }

  if (method === 'PUT' && pathname === '/api/me/password') {
    const user = await requireUser(req);
    const body = await readJson(req, 100000);
    if (!verifyPassword(String(body.oldPassword || ''), user.password_hash)) throw fail(400, 'Obecne hasło jest nieprawidłowe.');
    if (!strongPassword(String(body.newPassword || ''))) throw fail(400, 'Hasło: minimum 6 znaków, mała i duża litera, cyfra i znak specjalny.');
    await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, hashPassword(body.newPassword)]);
    await db.query('DELETE FROM sessions WHERE user_id = $1 AND token <> $2', [user.id, user.token]);
    return sendJson(res, 200, {ok: true});
  }

  if (method === 'PUT' && pathname === '/api/state') {
    const user = await requireUser(req);
    const body = await readJson(req, 3000000);
    return sendJson(res, 200, await saveState(user, body));
  }

  if (method === 'GET' && pathname === '/api/profiles') {
    const user = await requireUser(req);
    const {rows} = await db.query(
      `SELECT login, role, profile FROM users
       WHERE role IN ('user', 'employer') AND id <> $1 AND blocked_at IS NULL
       ORDER BY lower(login)`,
      [user.id]
    );
    return sendJson(res, 200, {profiles: rows.map(publicProfile)});
  }

  const profileItem = pathname.match(/^\/api\/profiles\/([^/]+)$/);
  if (profileItem && method === 'GET') {
    const user = await requireUser(req);
    let login;
    try { login = decodeURIComponent(profileItem[1]); } catch { throw fail(400, 'Podaj login profilu.'); }
    login = clip(login, 100).trim().toLowerCase();
    if (!validLogin(login)) throw fail(400, 'Podaj login profilu.');
    const {rows} = await db.query(
      `SELECT login, role, profile, (blocked_at IS NOT NULL) AS blocked FROM users
       WHERE login = $1 AND role IN ('user', 'employer') AND ($2::boolean OR blocked_at IS NULL)`,
      [login, user.role === 'admin']
    );
    if (!rows[0]) throw fail(404, 'Nie ma takiego profilu.');
    return sendJson(res, 200, {profile: publicProfile(rows[0])});
  }

  if (method === 'GET' && pathname === '/api/employer/offers') {
    const user = await requireUser(req);
    requireEmployer(user);
    const {rows} = await db.query(
      `SELECT ${JOB_FIELDS} FROM ${JOB_FROM} WHERE j.owner_id = $1 ORDER BY j.posted_on DESC NULLS LAST, j.title`,
      [user.id]
    );
    return sendJson(res, 200, {offers: rows.map(jobJson)});
  }

  if (method === 'POST' && pathname === '/api/employer/offers') {
    const user = await requireUser(req);
    requireEmployer(user);
    const offer = cleanOfferInput(await readJson(req, 100000));
    const slug = 'job-' + crypto.randomBytes(4).toString('hex');
    await db.query(
      `INSERT INTO job_offers (
         slug, title, company, category, industry, tags, requirements, nice,
         location, salary, employment_type, level, posted_on, description, owner_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, CURRENT_DATE, $13, $14)`,
      [slug, offer.title, offer.company, offer.category, offer.industry, offer.tags, offer.requirements, offer.nice, offer.location, offer.salary, offer.type, offer.level, offer.description, user.id]
    );
    return sendJson(res, 201, {offer: jobJson(await ownedOffer(slug, user.id))});
  }

  const employerOffer = pathname.match(/^\/api\/employer\/offers\/([^/]+)$/);
  if (employerOffer && (method === 'PATCH' || method === 'DELETE')) {
    const user = await requireUser(req);
    requireEmployer(user);
    let slug;
    try { slug = decodeURIComponent(employerOffer[1]); } catch { throw fail(400, 'Podaj id oferty.'); }
    if (!SLUG.test(slug)) throw fail(400, 'Podaj id oferty.');
    const current = await ownedOffer(slug, user.id);
    if (!current) throw fail(404, 'Nie ma takiej oferty na tym koncie.');
    if (method === 'DELETE') {
      await db.query('DELETE FROM job_offers WHERE slug = $1 AND owner_id = $2', [slug, user.id]);
      return sendJson(res, 200, {ok: true});
    }
    const offer = cleanOfferInput(await readJson(req, 100000));
    await db.query(
      `UPDATE job_offers SET title = $3, company = $4, category = $5, industry = $6, tags = $7,
         requirements = $8, nice = $9, location = $10, salary = $11, employment_type = $12, level = $13, description = $14
       WHERE slug = $1 AND owner_id = $2`,
      [slug, user.id, offer.title, offer.company, offer.category, offer.industry, offer.tags, offer.requirements, offer.nice, offer.location, offer.salary, offer.type, offer.level, offer.description]
    );
    return sendJson(res, 200, {offer: jobJson(await ownedOffer(slug, user.id))});
  }

  if (method === 'GET' && pathname === '/api/employer/candidates') {
    const user = await requireUser(req);
    requireEmployer(user);
    return sendJson(res, 200, await listCandidates(user.id));
  }

  const candidateDecision = pathname.match(/^\/api\/employer\/candidates\/(\d+)$/);
  if (candidateDecision && method === 'POST') {
    const user = await requireUser(req);
    requireEmployer(user);
    const body = await readJson(req, 10000);
    if (typeof body.accept !== 'boolean') throw fail(400, 'Podaj decyzję.');
    await decideCandidate(user.id, Number(candidateDecision[1]), body.accept);
    return sendJson(res, 200, {ok: true});
  }

  if (method === 'GET' && pathname === '/api/messages') {
    const user = await requireUser(req);
    if (user.role === 'admin') throw fail(403, 'Administrator nie prowadzi rozmów.');
    return sendJson(res, 200, {threads: await listThreads(user)});
  }

  const messageThread = pathname.match(/^\/api\/messages\/([^/]+)$/);
  if (messageThread && (method === 'GET' || method === 'POST')) {
    const user = await requireUser(req);
    const other = await chatPartner(user, messageThread[1]);
    if (method === 'GET') return sendJson(res, 200, {with: threadPerson(other), messages: await listThread(user.id, other.id)});
    await requireMutual(user, other);
    const payload = await readJson(req, 20000);
    const text = clip(payload.body, 1000).trim();
    if (text.length < 1) throw fail(400, 'Wpisz treść wiadomości.');
    const {rows} = await db.query(
      `INSERT INTO messages (sender_id, recipient_id, body) VALUES ($1, $2, $3)
       RETURNING id, body, created_at, sender_id`,
      [user.id, other.id, text]
    );
    return sendJson(res, 201, {message: messageJson(rows[0], user.id)});
  }

  if (method === 'GET' && pathname === '/api/reports') {
    return sendJson(res, 200, await listReports(await requireUser(req)));
  }

  if (method === 'POST' && pathname === '/api/reports') {
    const user = await requireUser(req);
    const body = await readJson(req, 100000);
    return sendJson(res, 201, await createReport(user, body));
  }

  const reportItem = pathname.match(/^\/api\/reports\/(\d+)$/);
  if (reportItem && method === 'PATCH') {
    const admin = await requireUser(req);
    requireAdmin(admin);
    const body = await readJson(req, 100000);
    return sendJson(res, 200, {report: await updateReport(Number(reportItem[1]), body)});
  }

  if (method === 'GET' && pathname === '/api/admin/accounts') {
    const admin = await requireUser(req);
    requireAdmin(admin);
    return sendJson(res, 200, await listAccounts());
  }

  if (method === 'POST' && pathname === '/api/admin/accounts/block') {
    const admin = await requireUser(req);
    requireAdmin(admin);
    const body = await readJson(req, 10000);
    if (typeof body.blocked !== 'boolean') throw fail(400, 'Podaj, czy konto ma być zablokowane.');
    return sendJson(res, 200, {account: await setBlocked(body.login, body.blocked)});
  }

  sendJson(res, 404, {error: 'Nieznany endpoint.'});
}

function requireEmployer(user) {
  if (user.role !== 'employer') throw fail(403, 'Oferty prowadzi konto pracodawcy.');
}

function cvExcerpt(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > 280 ? clean.slice(0, 277) + '…' : clean;
}

function candidateJson(row, withCv) {
  const profile = row.profile || {};
  const item = {
    id: Number(row.id),
    login: row.login,
    displayName: profile.displayName || row.login,
    position: profile.position || '',
    location: profile.location || '',
    jobId: row.job_slug,
    jobTitle: row.job_title,
    score: Number(row.score),
    excerpt: cvExcerpt(row.raw_text)
  };
  if (withCv) item.cvText = clip(row.raw_text, 8000);
  return item;
}

async function listCandidates(employerId) {
  const {rows} = await db.query(
    `SELECT m.id, m.score, m.employer_status, u.login, u.profile,
            j.slug AS job_slug, j.title AS job_title, cv.raw_text
     FROM matches m
     JOIN users u ON u.id = m.user_id
     JOIN job_offers j ON j.id = m.job_id
     LEFT JOIN LATERAL (
       SELECT raw_text FROM cvs
       WHERE user_id = u.id
       ORDER BY is_active DESC, updated_at DESC
       LIMIT 1
     ) cv ON true
     WHERE j.owner_id = $1 AND u.role = 'user' AND u.blocked_at IS NULL
       AND m.employer_status IN ('pending', 'accepted')
     ORDER BY m.matched_at DESC`,
    [employerId]
  );
  return {
    queue: rows.filter(row => row.employer_status === 'pending').map(row => candidateJson(row, false)),
    matches: rows.filter(row => row.employer_status === 'accepted').map(row => candidateJson(row, true))
  };
}

async function decideCandidate(employerId, matchId, accept) {
  const {rows} = await db.query(
    `UPDATE matches AS m
     SET employer_status = $3
     FROM job_offers j
     WHERE m.id = $1 AND m.job_id = j.id AND j.owner_id = $2 AND m.employer_status = 'pending'
     RETURNING m.id`,
    [matchId, employerId, accept ? 'accepted' : 'rejected']
  );
  if (!rows[0]) throw fail(404, 'Nie ma takiego zgłoszenia w kolejce.');
}

async function requireMutual(a, b) {
  const user = a.role === 'user' ? a : b;
  const employer = a.role === 'employer' ? a : b;
  const {rows} = await db.query(
    `SELECT 1
     FROM matches m
     JOIN job_offers j ON j.id = m.job_id
     WHERE m.user_id = $1 AND j.owner_id = $2 AND m.employer_status = 'accepted'
     LIMIT 1`,
    [user.id, employer.id]
  );
  if (!rows[0]) throw fail(403, 'Czat otwiera się po matchu.');
}

function threadPerson(row) {
  const profile = row.profile || {};
  return {
    login: row.login,
    role: row.role,
    displayName: profile.displayName || row.login
  };
}

function messageJson(row, meId) {
  return {
    id: Number(row.id),
    body: row.body,
    createdAt: iso(row.created_at),
    mine: Number(row.sender_id) === Number(meId)
  };
}

async function chatPartner(me, rawLogin) {
  if (me.role === 'admin') throw fail(403, 'Administrator nie prowadzi rozmów.');
  let login;
  try { login = decodeURIComponent(rawLogin); } catch { throw fail(400, 'Podaj login rozmówcy.'); }
  login = clip(login, 100).trim().toLowerCase();
  if (!validLogin(login) || login === me.login) throw fail(400, 'Podaj login rozmówcy.');
  const {rows} = await db.query(
    'SELECT id, login, role, profile, blocked_at FROM users WHERE login = $1',
    [login]
  );
  const other = rows[0];
  if (!other) throw fail(404, 'Nie ma takiego konta.');
  if (other.blocked_at) throw fail(400, 'To konto jest zablokowane.');
  const pair = new Set([me.role, other.role]);
  if (!(pair.has('user') && pair.has('employer'))) throw fail(403, 'Wiadomość idzie między kandydatem a pracodawcą.');
  return other;
}

async function listThread(meId, otherId) {
  const {rows} = await db.query(
    `SELECT id, body, created_at, sender_id
     FROM messages
     WHERE (sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1)
     ORDER BY created_at ASC
     LIMIT 200`,
    [meId, otherId]
  );
  return rows.map(row => messageJson(row, meId));
}

async function listThreads(me) {
  const {rows} = await db.query(
    `SELECT DISTINCT ON (other.id)
            other.login, other.role, other.profile, m.body, m.created_at
     FROM messages m
     JOIN users other ON other.id = CASE WHEN m.sender_id = $1 THEN m.recipient_id ELSE m.sender_id END
     WHERE m.sender_id = $1 OR m.recipient_id = $1
     ORDER BY other.id, m.created_at DESC`,
    [me.id]
  );
  return rows
    .map(row => ({...threadPerson(row), preview: clip(row.body, 80), createdAt: iso(row.created_at)}))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function wordList(value, max) {
  const items = [];
  for (const part of String(value || '').split(/[,;\n]/)) {
    const word = clip(part, 80).trim();
    if (!word || items.some(item => item.toLowerCase() === word.toLowerCase())) continue;
    items.push(word);
    if (items.length >= max) break;
  }
  return items;
}

function cleanOfferInput(body) {
  const source = body && typeof body === 'object' ? body : {};
  const title = clip(source.title, 200).trim();
  const description = clip(source.description, 4000).trim();
  const requirements = wordList(source.requirements, 12);
  if (title.length < 3) throw fail(400, 'Podaj nazwę stanowiska.');
  if (description.length < 10) throw fail(400, 'Opis musi mieć co najmniej 10 znaków.');
  if (!requirements.length) throw fail(400, 'Podaj choć jedno wymaganie, po przecinku.');
  const tags = wordList(source.tags, 12);
  return {
    title,
    company: clip(source.company, 200).trim() || 'Firma demonstracyjna',
    category: clip(source.category, 80).trim() || clip(source.industry, 80).trim() || 'Inne',
    industry: clip(source.industry, 80).trim() || 'Inne',
    tags: tags.length ? tags : requirements.slice(0, 8),
    requirements,
    nice: wordList(source.nice, 12),
    location: clip(source.location, 200).trim(),
    salary: clip(source.salary, 120).trim(),
    type: clip(source.type, 80).trim(),
    level: clip(source.level, 80).trim(),
    description
  };
}

async function ownedOffer(slug, ownerId) {
  const {rows} = await db.query(`SELECT ${JOB_FIELDS} FROM ${JOB_FROM} WHERE j.slug = $1 AND j.owner_id = $2`, [slug, ownerId]);
  if (!rows[0]) throw fail(404, 'Nie ma takiej oferty na tym koncie.');
  return rows[0];
}

function requireAdmin(user) {
  if (user.role !== 'admin') throw fail(403, 'Brak uprawnień.');
}

function publicProfile(row) {
  const profile = row.profile || {};
  return {
    login: row.login,
    role: row.role,
    displayName: profile.displayName || row.login,
    position: profile.position || '',
    location: profile.location || '',
    about: profile.about || '',
    experience: profile.experience || '',
    education: profile.education || '',
    skills: profile.skills || '',
    photo: profile.photo || '',
    blocked: Boolean(row.blocked)
  };
}

function accountJson(row) {
  const profile = row.profile || {};
  return {
    login: row.login,
    email: row.email,
    role: row.role,
    displayName: profile.displayName || row.login,
    blocked: Boolean(row.blocked_at),
    createdAt: iso(row.created_at)
  };
}

function reportJson(row) {
  return {
    id: Number(row.id),
    category: row.category,
    target: row.target || '',
    body: row.body,
    status: row.status,
    reply: row.reply || '',
    reporter: row.reporter || '',
    targetRole: row.target_role || null,
    targetBlocked: row.target_blocked == null ? null : Boolean(row.target_blocked),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function cleanReport(body) {
  const category = String(body.category || '');
  if (!REPORT_CATEGORIES.has(category)) throw fail(400, 'Wybierz rodzaj zgłoszenia.');
  const text = clip(body.body, 2000).trim();
  if (text.length < 10) throw fail(400, 'Opis musi mieć co najmniej 10 znaków.');
  let target = clip(body.target, 100).trim();
  if (category === 'account') {
    target = target.toLowerCase();
    if (!validLogin(target)) throw fail(400, 'Podaj login zgłaszanego konta.');
  } else if (category === 'offer') {
    if (!SLUG.test(target)) throw fail(400, 'Podaj id oferty, np. job-101.');
  } else {
    target = clip(target, 80).trim();
  }
  return {category, target, text};
}

async function reportQuota(reporterId) {
  const {rows} = await db.query(
    `SELECT count(*)::int AS n FROM reports WHERE reporter_id = $1 AND created_at >= ${REPORT_DAY}`,
    [reporterId]
  );
  const used = rows[0].n;
  return {limit: REPORT_LIMIT, used, remaining: Math.max(0, REPORT_LIMIT - used)};
}

const REPORT_SELECT = `SELECT r.id, r.category, r.target, r.body, r.status, r.reply, r.created_at, r.updated_at,
        reporter.login AS reporter, target.role AS target_role, target.blocked_at AS target_blocked
 FROM reports r
 JOIN users reporter ON reporter.id = r.reporter_id
 LEFT JOIN users target ON r.category = 'account' AND target.login = r.target`;

async function listReports(user) {
  const quota = await reportQuota(user.id);
  const sql = user.role === 'admin'
    ? `${REPORT_SELECT} ORDER BY r.created_at DESC`
    : `${REPORT_SELECT} WHERE r.reporter_id = $1 ORDER BY r.created_at DESC`;
  const {rows} = await db.query(sql, user.role === 'admin' ? [] : [user.id]);
  return {...quota, reports: rows.map(reportJson)};
}

async function createReport(user, body) {
  if (user.role === 'admin') throw fail(403, 'Administrator nie składa zgłoszeń.');
  const report = cleanReport(body);
  if (report.category === 'other') throw fail(400, 'Zgłoszenie dotyczy profilu albo oferty.');
  if (report.category === 'account' && report.target === user.login) throw fail(400, 'Nie możesz zgłosić własnego profilu.');
  return db.withTransaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [user.id]);
    if (report.category === 'account') {
      const found = await client.query('SELECT role FROM users WHERE login = $1', [report.target]);
      if (!found.rows[0]) throw fail(404, 'Nie ma takiego profilu.');
      if (found.rows[0].role === 'admin') throw fail(400, 'Tego profilu nie można zgłosić.');
    } else {
      const found = await client.query('SELECT 1 FROM job_offers WHERE slug = $1', [report.target]);
      if (!found.rows[0]) throw fail(404, 'Nie ma takiej oferty.');
    }
    const counted = await client.query(
      `SELECT count(*)::int AS n FROM reports WHERE reporter_id = $1 AND created_at >= ${REPORT_DAY}`,
      [user.id]
    );
    if (counted.rows[0].n >= REPORT_LIMIT) {
      throw fail(429, 'Limit 20 zgłoszeń na dobę został wykorzystany. Kolejna doba zaczyna się o północy czasu polskiego.');
    }
    const inserted = await client.query(
      `INSERT INTO reports (reporter_id, category, target, body)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [user.id, report.category, report.target, report.text]
    );
    const {rows} = await client.query(`${REPORT_SELECT} WHERE r.id = $1`, [inserted.rows[0].id]);
    return {
      report: reportJson(rows[0]),
      limit: REPORT_LIMIT,
      remaining: REPORT_LIMIT - counted.rows[0].n - 1
    };
  });
}

async function updateReport(id, body) {
  const status = String(body.status || '');
  if (!REPORT_STATUSES.has(status)) throw fail(400, 'Nieznany status zgłoszenia.');
  const reply = clip(body.reply, 2000).trim();
  const {rows} = await db.query('SELECT id, category, target FROM reports WHERE id = $1', [id]);
  if (!rows[0]) throw fail(404, 'Nie ma takiego zgłoszenia.');
  if (body.block) {
    if (rows[0].category !== 'account') throw fail(400, 'Z tego zgłoszenia nie da się zablokować konta.');
    await setBlocked(rows[0].target, true);
  }
  await db.query(
    'UPDATE reports SET status = $2, reply = $3, updated_at = NOW() WHERE id = $1',
    [id, status, reply]
  );
  const full = await db.query(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
  return reportJson(full.rows[0]);
}

async function listAccounts() {
  const {rows} = await db.query(
    `SELECT login, email, role, profile, blocked_at, created_at
     FROM users WHERE role IN ('user', 'employer')
     ORDER BY lower(login)`
  );
  const accounts = rows.map(accountJson);
  return {
    users: accounts.filter(item => item.role === 'user'),
    employers: accounts.filter(item => item.role === 'employer')
  };
}

async function setBlocked(login, blocked) {
  const name = clip(login, 100).trim().toLowerCase();
  if (!validLogin(name)) throw fail(400, 'Podaj login konta.');
  const {rows} = await db.query(
    'SELECT id, login, email, role, profile, blocked_at, created_at FROM users WHERE login = $1',
    [name]
  );
  const row = rows[0];
  if (!row) throw fail(404, 'Nie ma takiego konta.');
  if (row.role === 'admin') throw fail(400, 'Konta administratora nie można zablokować.');
  if (blocked) {
    await db.query('UPDATE users SET blocked_at = COALESCE(blocked_at, NOW()) WHERE id = $1', [row.id]);
    await db.query('DELETE FROM sessions WHERE user_id = $1', [row.id]);
  } else {
    await db.query('UPDATE users SET blocked_at = NULL WHERE id = $1', [row.id]);
  }
  return accountJson({...row, blocked_at: blocked ? (row.blocked_at || new Date()) : null});
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname === '/api/health' || url.pathname === '/extract-cv' || url.pathname.startsWith('/api/')) {
      await apiRoute(req, res, url);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 404, 'Nieznany endpoint');
    const filePath = publicFile(url.pathname);
    if (!filePath) return sendText(res, 404, 'Not found');
    fs.readFile(filePath, (error, data) => {
      if (error) return sendText(res, 404, 'Not found');
      const types = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.txt': 'text/plain; charset=utf-8',
        '.md': 'text/plain; charset=utf-8'
      };
      sendText(res, 200, data, types[path.extname(filePath)] || 'application/octet-stream');
    });
  } catch (error) {
    if (res.headersSent) return;
    const status = error.status || 500;
    if (status === 500) console.error(error);
    const message = status === 500 ? 'Błąd serwera.' : error.message;
    if (url.pathname.startsWith('/api/')) sendJson(res, status, {error: message});
    else sendText(res, status, message);
  }
}

if (require.main === module) {
  const server = http.createServer((req, res) => {
    handle(req, res).catch(error => {
      if (res.headersSent) return;
      console.error(error);
      sendJson(res, 500, {error: 'Błąd serwera.'});
    });
  });
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} jest zajęty. Zamknij poprzedni serwer.` : error.message);
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => console.log(`JobMatch działa: http://localhost:${PORT}`));
}

module.exports = {handle};

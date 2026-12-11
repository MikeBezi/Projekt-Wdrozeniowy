const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const {handle} = require('../server');
const db = require('../lib/db');

function listen() {
  const server = http.createServer((req, res) => {
    handle(req, res).catch(error => {
      if (!res.headersSent) {
        res.writeHead(500, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({error: error.message}));
      }
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function request(port, method, path, {cookie, body} = {}) {
  const payload = body == null ? null : Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      method,
      path,
      headers: {
        ...(payload ? {'Content-Type': 'application/json', 'Content-Length': payload.length} : {}),
        ...(cookie ? {Cookie: cookie} : {})
      }
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = {raw: text}; }
        const setCookie = [].concat(res.headers['set-cookie'] || []).join(';');
        const sid = setCookie.match(/sid=([^;]+)/);
        resolve({status: res.statusCode, json, cookie: sid ? 'sid=' + sid[1] : (cookie || '')});
      });
    });
    req.on('error', reject);
    req.end(payload || undefined);
  });
}

test('API trzyma konto, wynik i oferty w Postgresie', async (t) => {
  if (!(await db.ping())) {
    t.skip('Postgres nie odpowiada — pomijam test integracyjny');
    return;
  }
  const server = await listen();
  const port = server.address().port;
  const stamp = Date.now().toString(36);
  const login = 't' + stamp;
  const email = login + '@example.com';
  const password = 'Haslo1!';
  try {
    const hidden = await request(port, 'GET', '/.env');
    assert.equal(hidden.status, 404);
    const registered = await request(port, 'POST', '/api/auth/register', {
      body: {login, email, password, displayName: 'Test', autoLogin: true, role: 'admin'}
    });
    assert.equal(registered.status, 201);
    assert.equal(registered.json.recoveryCode.length, 32);
    const {rows} = await db.query('SELECT password_hash FROM users WHERE login = $1', [login]);
    assert.match(rows[0].password_hash, /^pbkdf2\$/);
    assert.equal(rows[0].password_hash.includes(password), false);

    const me = await request(port, 'GET', '/api/me', {cookie: registered.cookie});
    assert.equal(me.status, 200);
    assert.equal(me.json.user.role, 'user');
    const bossLogin = 'e' + stamp;
    const boss = await request(port, 'POST', '/api/auth/register', {
      body: {login: bossLogin, email: bossLogin + '@example.com', password, displayName: 'Firma', autoLogin: true, role: 'employer'}
    });
    assert.equal(boss.status, 201);
    const bossMe = await request(port, 'GET', '/api/me', {cookie: boss.cookie});
    assert.equal(bossMe.json.user.role, 'employer');
    assert.ok(me.json.jobs.length >= 54);
    assert.equal(me.json.jobs.some(job => job.id === 'job-101'), true);
    assert.equal('match' in me.json.jobs[0], false);

    const saved = await request(port, 'PUT', '/api/state', {
      cookie: registered.cookie,
      body: {
        profile: me.json.data.profile,
        cvs: [{
          id: 'cv-test',
          name: 'Test',
          position: 'Junior Frontend Developer',
          industry: 'IT',
          rawText: 'HTML, CSS, JavaScript, Git',
          skills: 'HTML, CSS, JavaScript, Git'
        }],
        activeCvId: 'cv-test',
        notes: [],
        matches: [{id: 'job-101'}, {id: 'job-113'}],
        rejected: []
      }
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.matches.length, 1);
    assert.equal(saved.json.matches[0].id, 'job-101');
    assert.equal(saved.json.matches[0].match, 100);
    assert.ok(saved.json.warnings.length >= 1);

    const recalculated = await request(port, 'PUT', '/api/state', {
      cookie: registered.cookie,
      body: {
        profile: me.json.data.profile,
        cvs: [{
          id: 'cv-test',
          name: 'Test',
          position: 'Kucharz',
          industry: 'Gastronomia',
          rawText: 'Gotowanie i kuchnia',
          skills: 'Gotowanie'
        }],
        activeCvId: 'cv-test',
        notes: [],
        matches: [{id: 'job-101', matchedAt: saved.json.matches[0].matchedAt}],
        rejected: []
      }
    });
    assert.equal(recalculated.status, 200);
    assert.equal(recalculated.json.matches.length, 1);
    assert.equal(recalculated.json.matches[0].match, 0);

    for (const [loginName, pass, role] of [['admin', 'Admin1!', 'admin'], ['user', 'User1!', 'user'], ['pracodawca', 'Praca1!', 'employer']]) {
      const seeded = await request(port, 'POST', '/api/auth/login', {body: {login: loginName, password: pass}});
      assert.equal(seeded.status, 200, loginName);
      const who = await request(port, 'GET', '/api/me', {cookie: seeded.cookie});
      assert.equal(who.json.user.role, role);
      await request(port, 'POST', '/api/auth/logout', {cookie: seeded.cookie});
    }

    const employer = await request(port, 'POST', '/api/auth/login', {body: {login: 'pracodawca', password: 'Praca1!'}});
    assert.equal(employer.status, 200);
    const listed = await request(port, 'GET', '/api/employer/offers', {cookie: employer.cookie});
    assert.equal(listed.status, 200);
    assert.equal(listed.json.offers.some(item => item.id === 'job-101' && item.employerLogin === 'pracodawca'), true);
    const forbidden = await request(port, 'GET', '/api/employer/offers', {cookie: registered.cookie});
    assert.equal(forbidden.status, 403);
    const made = await request(port, 'POST', '/api/employer/offers', {
      cookie: employer.cookie,
      body: {
        title: 'Tester ofert',
        company: 'Firma demonstracyjna',
        industry: 'IT',
        location: 'Kraków',
        description: 'Oferta tworzona w teście panelu pracodawcy.',
        requirements: 'HTML, CSS'
      }
    });
    assert.equal(made.status, 201);
    assert.equal(made.json.offer.employerLogin, 'pracodawca');
    const renamed = await request(port, 'PATCH', '/api/employer/offers/' + made.json.offer.id, {
      cookie: employer.cookie,
      body: {
        title: 'Tester ofert po zmianie',
        company: 'Firma demonstracyjna',
        industry: 'IT',
        location: 'Kraków',
        description: 'Oferta tworzona w teście panelu pracodawcy.',
        requirements: 'HTML, CSS'
      }
    });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.json.offer.title, 'Tester ofert po zmianie');
    const removed = await request(port, 'DELETE', '/api/employer/offers/' + made.json.offer.id, {cookie: employer.cookie});
    assert.equal(removed.status, 200);
    const candidates = await request(port, 'GET', '/api/employer/candidates', {cookie: employer.cookie});
    assert.equal(candidates.status, 200);
    const interest = candidates.json.queue.find(item => item.login === login);
    assert.ok(interest);
    assert.equal(interest.jobId, 'job-101');
    const userCandidates = await request(port, 'GET', '/api/employer/candidates', {cookie: registered.cookie});
    assert.equal(userCandidates.status, 403);
    const deniedChat = await request(port, 'POST', '/api/messages/admin', {
      cookie: registered.cookie,
      body: {body: 'Admin nie jest rozmówcą.'}
    });
    assert.equal(deniedChat.status, 403);
    const tooEarly = await request(port, 'POST', '/api/messages/pracodawca', {
      cookie: registered.cookie,
      body: {body: 'Za wcześnie na czat.'}
    });
    assert.equal(tooEarly.status, 403);
    const decided = await request(port, 'POST', '/api/employer/candidates/' + interest.id, {
      cookie: employer.cookie,
      body: {accept: true}
    });
    assert.equal(decided.status, 200);
    const after = await request(port, 'GET', '/api/employer/candidates', {cookie: employer.cookie});
    assert.equal(after.json.queue.some(item => item.login === login), false);
    assert.equal(after.json.matches.some(item => item.login === login && item.jobId === 'job-101'), true);
    const sent = await request(port, 'POST', '/api/messages/pracodawca', {
      cookie: registered.cookie,
      body: {body: 'Dzień dobry, czy staż jest jeszcze otwarty?'}
    });
    assert.equal(sent.status, 201);
    assert.equal(sent.json.message.mine, true);
    const reply = await request(port, 'POST', '/api/messages/' + login, {
      cookie: employer.cookie,
      body: {body: 'Tak, napisz dwa zdania o sobie.'}
    });
    assert.equal(reply.status, 201);
    const thread = await request(port, 'GET', '/api/messages/pracodawca', {cookie: registered.cookie});
    assert.equal(thread.status, 200);
    assert.equal(thread.json.messages.length, 2);
    assert.equal(thread.json.messages[1].mine, false);
    const inbox = await request(port, 'GET', '/api/messages', {cookie: employer.cookie});
    assert.equal(inbox.json.threads.some(item => item.login === login), true);
    await request(port, 'POST', '/api/auth/logout', {cookie: employer.cookie});

    const created = await request(port, 'POST', '/api/reports', {
      cookie: registered.cookie,
      body: {category: 'account', target: 'pracodawca', body: 'Konto wygląda na fałszywe, brak prawdziwej firmy.'}
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.remaining, 19);
    const selfReport = await request(port, 'POST', '/api/reports', {
      cookie: registered.cookie,
      body: {category: 'account', target: login, body: 'To jest zgłoszenie własnego profilu.'}
    });
    assert.equal(selfReport.status, 400);
    const profiles = await request(port, 'GET', '/api/profiles', {cookie: registered.cookie});
    assert.equal(profiles.status, 200);
    assert.equal(profiles.json.profiles.some(item => item.login === 'pracodawca'), true);
    assert.equal(profiles.json.profiles.some(item => item.login === login), false);
    assert.equal(profiles.json.profiles.some(item => item.login === 'admin'), false);
    const one = await request(port, 'GET', '/api/profiles/pracodawca', {cookie: registered.cookie});
    assert.equal(one.status, 200);
    assert.equal(one.json.profile.login, 'pracodawca');
    assert.equal(one.json.profile.email, undefined);
    const own = await request(port, 'GET', '/api/reports', {cookie: registered.cookie});
    assert.equal(own.json.reports.length, 1);
    const deniedList = await request(port, 'GET', '/api/admin/accounts', {cookie: registered.cookie});
    assert.equal(deniedList.status, 403);
    const deniedPatch = await request(port, 'PATCH', '/api/reports/' + created.json.report.id, {
      cookie: registered.cookie,
      body: {status: 'closed', reply: 'sam sobie'}
    });
    assert.equal(deniedPatch.status, 403);

    const admin = await request(port, 'POST', '/api/auth/login', {body: {login: 'admin', password: 'Admin1!'}});
    assert.equal(admin.status, 200);
    const adminReport = await request(port, 'POST', '/api/reports', {
      cookie: admin.cookie,
      body: {category: 'account', target: 'user', body: 'Administrator nie powinien tego wysłać.'}
    });
    assert.equal(adminReport.status, 403);
    const accounts = await request(port, 'GET', '/api/admin/accounts', {cookie: admin.cookie});
    assert.equal(accounts.status, 200);
    assert.equal(accounts.json.users.some(item => item.login === login), true);
    assert.equal(accounts.json.employers.some(item => item.login === 'pracodawca'), true);
    assert.equal(accounts.json.users.some(item => item.role === 'employer'), false);
    const keepAdmin = await request(port, 'POST', '/api/admin/accounts/block', {
      cookie: admin.cookie,
      body: {login: 'admin', blocked: true}
    });
    assert.equal(keepAdmin.status, 400);
    const patched = await request(port, 'PATCH', '/api/reports/' + created.json.report.id, {
      cookie: admin.cookie,
      body: {status: 'progress', reply: 'Sprawdzam to konto.'}
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.json.report.status, 'progress');

    const blocked = await request(port, 'POST', '/api/admin/accounts/block', {
      cookie: admin.cookie,
      body: {login, blocked: true}
    });
    assert.equal(blocked.status, 200);
    assert.equal(blocked.json.account.blocked, true);
    const kicked = await request(port, 'GET', '/api/me', {cookie: registered.cookie});
    assert.equal(kicked.status, 401);
    const refused = await request(port, 'POST', '/api/auth/login', {body: {login, password}});
    assert.equal(refused.status, 403);
    const opened = await request(port, 'POST', '/api/admin/accounts/block', {
      cookie: admin.cookie,
      body: {login, blocked: false}
    });
    assert.equal(opened.status, 200);
    const back = await request(port, 'POST', '/api/auth/login', {body: {login, password}});
    assert.equal(back.status, 200);

    await db.query(
      `INSERT INTO reports (reporter_id, category, target, body)
       SELECT u.id, 'other', '', 'dopelnienie limitu dobowego'
       FROM users u CROSS JOIN generate_series(1, 19) WHERE u.login = $1`,
      [login]
    );
    const loose = await request(port, 'POST', '/api/reports', {
      cookie: back.cookie,
      body: {category: 'other', body: 'To nie jest profil ani oferta, więc odpada.'}
    });
    assert.equal(loose.status, 400);
    const flood = await request(port, 'POST', '/api/reports', {
      cookie: back.cookie,
      body: {category: 'offer', target: 'job-101', body: 'To zgłoszenie wpada już po dwudziestym.'}
    });
    assert.equal(flood.status, 429);

    await request(port, 'POST', '/api/auth/logout', {cookie: admin.cookie});
    const loggedOut = await request(port, 'POST', '/api/auth/logout', {cookie: back.cookie});
    assert.equal(loggedOut.status, 200);
    const again = await request(port, 'GET', '/api/me', {cookie: loggedOut.cookie});
    assert.equal(again.status, 401);
  } finally {
    await db.query('DELETE FROM users WHERE login = ANY($1::text[])', [[login, 'e' + stamp]]);
    await new Promise(resolve => server.close(resolve));
  }
});

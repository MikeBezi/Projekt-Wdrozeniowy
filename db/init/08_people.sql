INSERT INTO users (login, email, password_hash, role, profile) VALUES
  ('marek', 'marek@jobmatch.local', 'pbkdf2$120000$p5oyP0YB-aFTACHxO38-og$Azo5UyLO31niTohgxFMNX57nLH8hhcUzZ7QUy7ID0fQ', 'user', '{"displayName":"Marek Kowalski","email":"marek@jobmatch.local","position":"Junior Python Developer","location":"Kraków","about":"python i sql. szukam backendu, krakow albo zdalnie","experience":"api z logowaniem na zaliczenie, git uzywam normalnie","education":"inf, inzynierka w toku","skills":"Python, SQL, Git, REST API","photo":""}'::jsonb),
  ('julia', 'julia@jobmatch.local', 'pbkdf2$120000$M2vwGbkAMfOGQUhJ-z6M1w$77L7kXhKBpU11V7LbYKpfAlXP8TNCSu0rHrxHqNYssk', 'user', '{"displayName":"Julia Wiśniewska","email":"julia@jobmatch.local","position":"UX Designer","location":"Wrocław","about":"figma na co dzien. badania z uzytkownikami raz, na studiach, nie w firmie","experience":"formularz rekrutacji na uczelni (5 osob)\nprototyp apki do notatek, sam","education":"wzornictwo, licencjat","skills":"Figma, Badania użytkowników, Prototypowanie, Dostępność","photo":""}'::jsonb),
  ('piotr', 'piotr@jobmatch.local', 'pbkdf2$120000$wIjDlhkZo2ZsALKtwzxfwQ$Z_VaIwshygmCatU_skIzqO8tPC82QKjekhpSZNDYfnk', 'user', '{"displayName":"Piotr Zieliński","email":"piotr@jobmatch.local","position":"Tester oprogramowania","location":"Gdańsk","about":"tester reczny. jira, sql do danych, postman jak jest api","experience":"scenariusze do listy zadan, na zaliczenie. komercji nie bylo","education":"informatyka","skills":"Testowanie, SQL, Jira, Postman","photo":""}'::jsonb),
  ('lumen', 'lumen@jobmatch.local', 'pbkdf2$120000$Iu1XbSGC4f_0J2sZNF1MWg$D22kmImk4owIlKTVVxAX9pOIFcAXD7FbBnLJwjwhkjw', 'employer', '{"displayName":"Magdalena Król","email":"lumen@jobmatch.local","position":"Specjalistka ds. rekrutacji","location":"Warszawa","about":"studio lumen. pierwsza rozmowa u mnie, druga juz z produktem","experience":"rekrutacja od 2020, wczesniej staz w hr","education":"psychologia mgr","skills":"rekrutacja","photo":""}'::jsonb),
  ('huta', 'huta@jobmatch.local', 'pbkdf2$120000$QB80Fy0Uxl41uqXBLnGrHQ$riwH55tIWxVPWkQHzqZ_r_lOgXXv-S6kki7qvICHnZA', 'employer', '{"displayName":"Adam Wójcik","email":"huta@jobmatch.local","position":"Specjalista ds. rekrutacji IT","location":"Poznań","about":"huta danych, poznan. biore ludzi od sql i pythona","experience":"rekrutacja it od 2019","education":"zarzadzanie","skills":"rekrutacja it","photo":""}'::jsonb),
  ('linia', 'linia@jobmatch.local', 'pbkdf2$120000$6leZs3o0rWbrzB1gCYCrUQ$yxdgL06PPrBSosQP-p9J6rOWMrsbdc9vHsuw2Mnxn4c', 'employer', '{"displayName":"Karolina Maj","email":"linia@jobmatch.local","position":"Rekruterka","location":"Gdańsk","about":"linia produktu, gdansk. szukam qa, reszta stanowisk idzie obok","experience":"od 2021, wczesniej ogarnialam staze","education":"socjologia lic.","skills":"rekrutacja","photo":""}'::jsonb)
ON CONFLICT (login) DO UPDATE SET
  email = EXCLUDED.email,
  password_hash = EXCLUDED.password_hash,
  role = EXCLUDED.role,
  profile = EXCLUDED.profile;

INSERT INTO cvs (
  user_id, slug, name, position, skills, description, raw_text, industry,
  summary, experience, education, is_active
)
SELECT u.id, v.slug, v.name, v.position, v.skills, v.description, v.raw_text, 'IT',
  v.summary, v.experience, v.education, TRUE
FROM users u
JOIN (VALUES
  ('marek', 'cv-marek', 'CV — Marek Kowalski', 'Junior Python Developer', 'Python, SQL, Git, REST API',
   'python, krakow',
   E'Marek Kowalski\npython\n\nPython, SQL, Git, REST API\napi z logowaniem, baza postgres, na zaliczenie\nstudia w krakowie, jeszcze trwa',
   'python i sql',
   E'api + logowanie, jeden projekt',
   'inf, w toku'),
  ('julia', 'cv-julia', 'CV — Julia Wiśniewska', 'UX Designer', 'Figma, Badania użytkowników, Prototypowanie, Dostępność',
   'ux, wroclaw',
   E'Julia Wisniewska\n\nFigma codziennie.\nBadania użytkowników: formularz na uczelni, 5 osob.\nPrototypowanie makiet do apki z notatkami.\nDostępność - kontrast i focus, nie pelny audyt.\nwzornictwo lic.',
   'figma, jeden research',
   E'formularz rekrutacji\nprototyp notatek',
   'wzornictwo lic.'),
  ('piotr', 'cv-piotr', 'CV — Piotr Zieliński', 'Tester oprogramowania', 'Testowanie, SQL, Jira, Postman',
   'qa, gdansk',
   E'Piotr Zielinski\ntester\n\nTestowanie reczne, Jira, SQL, Postman\nscenariusze do apki z lista zadan, bez pracy w firmie\ninformatyka',
   'jira i sql',
   E'scenariusze na zaliczenie',
   'informatyka')
) AS v(login, slug, name, position, skills, description, raw_text, summary, experience, education)
  ON u.login = v.login
ON CONFLICT (user_id, slug) DO UPDATE SET
  name = EXCLUDED.name,
  position = EXCLUDED.position,
  skills = EXCLUDED.skills,
  description = EXCLUDED.description,
  raw_text = EXCLUDED.raw_text,
  industry = EXCLUDED.industry,
  summary = EXCLUDED.summary,
  experience = EXCLUDED.experience,
  education = EXCLUDED.education,
  is_active = TRUE;

INSERT INTO job_offers (
  slug, title, company, category, industry, tags, requirements, nice,
  location, salary, employment_type, level, posted_on, description, owner_id
)
SELECT v.slug, v.title, v.company, v.category, 'IT', v.tags, v.requirements, v.nice,
  v.location, v.salary, 'Pełny etat', 'Junior', '2026-12-10'::date, v.description, u.id
FROM users u
JOIN (VALUES
  ('lumen', 'job-201', 'Projektant UX', 'Studio Lumen', 'UX',
   ARRAY['Figma', 'Prototypowanie', 'Badania użytkowników']::text[],
   ARRAY['Figma', 'Prototypowanie', 'Badania użytkowników']::text[],
   ARRAY['Dostępność']::text[],
   'Wrocław / zdalnie', '7 000–10 000 zł',
   'UX do produktu. Figma musi byc, badania tez. Wroclaw albo zdalnie.'),
  ('huta', 'job-202', 'Analityk danych', 'Huta Danych', 'Analiza',
   ARRAY['SQL', 'Python', 'Excel']::text[],
   ARRAY['SQL', 'Python', 'Excel']::text[],
   ARRAY['Git']::text[],
   'Poznań / hybrydowo', '6 500–9 000 zł',
   'SQL i python, raporty. Poznan, 2 dni w biurze.'),
  ('linia', 'job-203', 'Tester manualny', 'Linia Produktu', 'QA',
   ARRAY['Testowanie', 'Jira', 'SQL']::text[],
   ARRAY['Testowanie', 'Jira', 'SQL']::text[],
   ARRAY['Postman']::text[],
   'Gdańsk / hybrydowo', '5 800–7 800 zł',
   'qa manualne, jira, czasem sql. Gdansk, biuro 3 dni.')
) AS v(login, slug, title, company, category, tags, requirements, nice, location, salary, description)
  ON u.login = v.login
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  company = EXCLUDED.company,
  category = EXCLUDED.category,
  industry = EXCLUDED.industry,
  tags = EXCLUDED.tags,
  requirements = EXCLUDED.requirements,
  nice = EXCLUDED.nice,
  location = EXCLUDED.location,
  salary = EXCLUDED.salary,
  employment_type = EXCLUDED.employment_type,
  level = EXCLUDED.level,
  posted_on = EXCLUDED.posted_on,
  description = EXCLUDED.description,
  owner_id = EXCLUDED.owner_id;

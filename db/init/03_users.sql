INSERT INTO users (login, email, password_hash, role, profile) VALUES
  ('admin', 'admin@jobmatch.local', 'pbkdf2$120000$I2rfdeHcNUT3wzHi0z5nUA$nLt66GwmopdyPFyaZAq10rV2NVMk2XQlqgoXS9nW3TI', 'admin', '{"displayName":"Admin","email":"admin@jobmatch.local","position":"","location":"","about":"","experience":"","education":"","skills":"","photo":""}'::jsonb),
  ('user', 'user@jobmatch.local', 'pbkdf2$120000$S2A8DFbbhSBGVyY1f-pdNg$_BQtyaMOcbPyd2_me3GXBJ_3T1BoxwiA5Gh2pR5CaCU', 'user', '{"displayName":"Anna Nowak","email":"user@jobmatch.local","position":"Junior Frontend Developer","location":"Warszawa","about":"szukam junior frontu. html/css ogarniam, js tez, reacta robie po godzinach","experience":"2024 strona dla kolegi\n2025 lista zadan, sam js, bez frameworka","education":"informatyka, 6 semestr","skills":"HTML, CSS, JavaScript, Git, React","photo":""}'::jsonb),
  ('pracodawca', 'pracodawca@jobmatch.local', 'pbkdf2$120000$TrC2GQWhBEOYGhcgRYuI9Q$m7YSPXrzuqchS4Z6K-h6yJolhGC65PPiJpI9HHY_tXs', 'employer', '{"displayName":"Tomasz Lewandowski","email":"pracodawca@jobmatch.local","position":"Specjalista ds. rekrutacji","location":"Kraków","about":"rekruter, krakow. glownie biuro i it, jak cv pasuje to dzwonie","experience":"od 2021 rekrutacja, wczesniej staze w hr","education":"zarzadzanie lic.","skills":"rekrutacja, rozmowy","photo":""}'::jsonb)
ON CONFLICT (login) DO UPDATE SET
  email = EXCLUDED.email,
  password_hash = EXCLUDED.password_hash,
  role = EXCLUDED.role,
  profile = EXCLUDED.profile;

INSERT INTO cvs (
  user_id, slug, name, position, skills, description, raw_text, industry,
  summary, experience, education, is_active
)
SELECT u.id,
  'cv-anna',
  'CV — Anna Nowak',
  'Junior Frontend Developer',
  'HTML, CSS, JavaScript, Git, React',
  'frontend, warszawa',
  E'Anna Nowak\njunior frontend\n\nHTML, CSS, JavaScript, Git\nReact - jeden projekt, reszta to html/css\n\nstrona wizytowka 2024, lista zadan 2025\nstudia: informatyka, jeszcze nie skonczone',
  'IT',
  'html/css/js, react slabo',
  E'2024 strona dla kolegi\n2025 lista zadan',
  'informatyka, 6 semestr',
  TRUE
FROM users u
WHERE u.login = 'user'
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

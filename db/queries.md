# Zapytania pod backend

Plik dla backendu — gotowe SQL-e pod endpointy.
Baza stoi na Dockerze, frontend na razie i tak siedzi na localStorage — do zmainy.

## Połączenie

Sprawdzenie że baza żyje:

```bash
docker compose ps
docker compose exec postgres psql -U projekt_app -d projekt_wdrozeniowy
```

---

## users — konta

--rejestracja - backend dostaje login + hasło, HASHUJE hasło u siebie, potem INSERT
--password_hash - NIE wrzucamy plaintextu z formularza (w seedzie demo jest wyjątek pod dev)
```sql
INSERT INTO users (login, password_hash)
VALUES ($1, $2)
RETURNING id, login, created_at;
```

--login - szukamy usera po loginie, backend porównuje hash
```sql
SELECT id, login, password_hash, created_at
FROM users
WHERE login = $1;
```

--czy login zajęty (przed rejestracją)
```sql
SELECT 1 FROM users WHERE login = $1;
```

---

## cvs — CV usera

--lista CV konkretnego usera
```sql
SELECT id, user_id, name, position, skills, description, updated_at
FROM cvs
WHERE user_id = $1
ORDER BY updated_at DESC;
```

--dodanie CV
--user_id bierzesz z sesji / tokena po zalogowaniu, nie z formularza na wiarę
```sql
INSERT INTO cvs (user_id, name, position, skills, description)
VALUES ($1, $2, $3, $4, $5)
RETURNING *;
```

--edycja CV (tylko swoje — WHERE id + user_id)
```sql
UPDATE cvs
SET name = $3,
    position = $4,
    skills = $5,
    description = $6,
    updated_at = NOW()
WHERE id = $1 AND user_id = $2
RETURNING *;
```

--usunięcie CV
```sql
DELETE FROM cvs
WHERE id = $1 AND user_id = $2;
```

---

## notes — notatki

--lista notatek usera
```sql
SELECT id, user_id, text, created_at
FROM notes
WHERE user_id = $1
ORDER BY created_at DESC;
```

--dodanie notatki
```sql
INSERT INTO notes (user_id, text)
VALUES ($1, $2)
RETURNING *;
```

--usunięcie notatki
```sql
DELETE FROM notes
WHERE id = $1 AND user_id = $2;
```

---

## job_offers — oferty (na start z seeda)

--filtr oferty, najlepsze match_score na górze
```sql
SELECT j.id, j.title, j.company, j.tags, j.match_score
FROM job_offers j
WHERE j.id NOT IN (SELECT job_id FROM matches WHERE user_id = $1)
  AND j.id NOT IN (SELECT job_id FROM rejects WHERE user_id = $1)
ORDER BY j.match_score DESC;
```

--oferta po id
```sql
SELECT id, title, company, tags, match_score
FROM job_offers
WHERE id = $1;
```

---

## matches — kliknięcie „Dopasuj”

--zapis dopasowania
--UNIQUE(user_id, job_id) — drugi raz ta sama para wywali błąd, backend może złapać i zwrócić „już dopasowane”
```sql
INSERT INTO matches (user_id, job_id)
VALUES ($1, $2)
RETURNING *;
```

--lista matchy usera + dane oferty
```sql
SELECT m.id,
       m.matched_at,
       j.id AS job_id,
       j.title,
       j.company,
       j.tags,
       j.match_score
FROM matches m
JOIN job_offers j ON j.id = m.job_id
WHERE m.user_id = $1
ORDER BY m.matched_at DESC;
```

## rejects — kliknięcie „Odrzuć”

--zapis odrzucenia
--UNIQUE(user_id, job_id) — drugi raz ta sama para wywali błąd
```sql
INSERT INTO rejects (user_id, job_id)
VALUES ($1, $2)
RETURNING *;
```

--lista odrzuconych + dane oferty (opcjonalnie, jak będzie widok „odrzucone”)
```sql
SELECT r.id,
       r.rejected_at,
       j.id AS job_id,
       j.title,
       j.company,
       j.tags,
       j.match_score
FROM rejects r
JOIN job_offers j ON j.id = r.job_id
WHERE r.user_id = $1
ORDER BY r.rejected_at DESC;
```


--cofnięcie dopasowania
```sql
DELETE FROM matches
WHERE id = $1 AND user_id = $2;
```

## Sugestia podziału endpointów

| Co robi user na stronie | SQL z tego pliku |
|-------------------------|------------------|
| Rejestracja | INSERT users |
| Logowanie | SELECT users po login |
| Lista ofert | SELECT job_offers |
| Dopasuj | INSERT matches |
| Moje dopasowania | SELECT matches JOIN job_offers |
| Moje CV / notatki | SELECT/INSERT/UPDATE/DELETE cvs lub notes |
| Odrzuć | INSERT rejects |
| Oferty do swipe | SELECT job_offers bez matches/rejects |
| Cofnij dopasowanie | DELETE matches |

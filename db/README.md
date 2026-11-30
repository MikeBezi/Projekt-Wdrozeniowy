# Baza danych (DB)

## Ważne — reset po zmianach w SQL

Pliki z `init/` (`01_schema.sql`, `02_seed.sql`) odpalają się **tylko raz** — przy pierwszym utworzeniu volume Dockera.

Jak zmieniasz schema albo seed (np. dorzucasz oferty), **stary kontener tego nie dociągnie sam**. Trzeba zresetować bazę:

```bash
docker compose down -v
docker compose up -d
```

`-v` kasuje volume z danymi → przy starcie znowu lecą schema + seed od zera.
Bez `-v` zostają stare tabele / stare rekordy.

---

## Pliki w tym folderze

| Plik / folder | Po co |
|---------------|--------|
| `init/01_schema.sql` | tworzenie tabel + indeksy (odpala się przy pierwszym starcie kontenera) |
| `init/02_seed.sql` | dane startowe (3 userów, 12 ofert, 3 CV, 7 notatek, 5 matchy) |
| `queries.md` | gotowe SQL-e pod endpointy — **dla backendu** |

---


## Tabele

| Tabela | Opis |
|--------|------|
| `users` | konta (login + password_hash) |
| `cvs` | CV usera |
| `notes` | notatki usera |
| `job_offers` | oferty pracy (na start z seeda) |
| `matches` | kto kliknął Dopasuj na którą ofertę |
| `rejects` | kto kliknął Odrzuć (żeby nie pokazywać oferty znowu) |

Szczegóły kolumn: komentarze w `init/01_schema.sql`.

---

## Co jest w `queries.md` (spis)

Plik `queries.md` = most między DB a API. Backend bierze stamtąd SQL, owija w routy.

### users — konta
- rejestracja → `INSERT` (trza zrobić hash hasła)
- login → `SELECT` po loginie
- czy login zajęty → `SELECT 1`

### cvs — CV
- lista CV usera
- dodanie CV
- edycja CV (tylko swoje: `id` + `user_id`)
- usunięcie CV

### notes — notatki
- lista notatek usera
- dodanie notatki
- usunięcie notatki

### job_offers — oferty
- oferty do swipe (pomija matched i rejected)
- oferta po id

### matches — Dopasuj
- zapis dopasowania (`INSERT`)
- lista matchy usera + dane oferty (`JOIN`)
- cofnięcie dopasowania (`DELETE`)

### rejects — Odrzuć
- zapis odrzucenia (`INSERT`)
- lista odrzuconych + dane oferty (`JOIN`)


### Mapowanie ekran → SQL (skrót)
| Co robi user | Co z `queries.md` |
|--------------|-------------------|
| Rejestracja | INSERT users |
| Logowanie | SELECT users |
| Lista ofert | SELECT job_offers |
| Dopasuj | INSERT matches |
| Moje dopasowania | SELECT matches JOIN job_offers |
| CV / notatki | SELECT/INSERT/UPDATE/DELETE cvs lub notes |
| Odrzuć | INSERT rejects |
| Oferty do swipe | SELECT job_offers bez matches/rejects |

Pełne zapytania z `$1`, `$2` itd.: patrz **[queries.md](queries.md)**.

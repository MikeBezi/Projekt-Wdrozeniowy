# Frontend — luźne pomysły

Baza i `db/queries.md` już są — poniżej rzeczy, które fajnie rozbić na UI **i** osobne endpointy pod backend.

---

## 1. Filtry ofert (checkboxy / chipy)

**UI:** przed kartą oferty — „czego szukam”:
- Frontend / Backend / Fullstack / Support / QA / Intern
- technologie: HTML, CSS, JS, React, SQL, Git…
- opcjonalnie(?): min. % dopasowania (suwak)

**Backend (później):** np. `GET /api/jobs?tags=React,JavaScript`  
albo filtr po stronie frontu na liście z `GET /api/jobs`.


---

## 2. CV jako osobny „moduł” / endpointy

Teraz: zapis CV = jeden przycisk w dashboardzie.

Rozbicie:
- lista CV — `GET /api/cvs`
- dodaj — `POST /api/cvs`
- edytuj — `PUT /api/cvs/:id`
- usuń — `DELETE /api/cvs/:id`

**UI:** osobna zakładka / widok „Moje CV” (nie wszystko na jednej scrollowanej stronie).  
Przycisk „Użyj tego CV do matchowania” (które CV liczy skills vs tagi ofert).

---

## 3. Profil użytkownika (osobno od auth)

Teraz: tylko login + hasło przy starcie.

**UI — edycja profilu:**
- wyświetlana nazwa / imię
- email (opcjonalnie)
- zmiana hasła
- ewentualnie preferowane stanowisko (domyślny filtr ofert)

**Backend:**
- `GET /api/me`
- `PUT /api/me` (dane profilu)
- `PUT /api/me/password`

Login/rejestracja zostają osobno: `POST /api/auth/register`, `POST /api/auth/login`.

---

## 4. Notatki

- lista / dodaj / usuń
- endpointy jak w `db/queries.md` (`notes`)
- UI: krótsza lista + „archiwum” albo pin ważnych

---

## 5. Oferty + matche — rozdzielone widoki

**Oferty (swipe):**
- karta, odrzuć / dopasuj
- filtr z pkt. 1


**Moje dopasowania:**
- osobna sekcja / zakładka: lista zaakceptowanych (JOIN z queries)
- możliwość cofnięcia dopasowania

Odrzucenia: tabela `rejects` w DB.

---

## 6. UX / layout (bez API)

- zakładki: Profil | CV | Oferty | Dopasowania | Notatki | Odrzucone
- stany puste: „Brak CV — dodaj pierwsze”, „Brak matchy”
- loading / błąd fetcha („baza niedostępna”)

---


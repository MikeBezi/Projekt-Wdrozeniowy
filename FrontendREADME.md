# Frontend — luźne pomysły / co poprawić

Stan teraz: auth + notatki + kreator CV + swipe ofert, wszystko na `localStorage` (+ backup plikowy).  
Baza i `db/queries.md` już są — poniżej rzeczy, które fajnie rozbić na UI **i** osobne endpointy pod backend.

---

## 1. Filtry ofert (checkboxy / chipy)

**UI:** przed kartą oferty — „czego szukam”:
- Frontend / Backend / Fullstack / Support / QA / Intern
- technologie: HTML, CSS, JS, React, SQL, Git…
- opcjonalnie: min. % dopasowania (suwak)

**Backend (później):** np. `GET /api/jobs?tags=React,JavaScript`  
albo filtr po stronie frontu na liście z `GET /api/jobs` (na start wystarczy).

**Po co:** swipe ma sens dopiero jak nie lecisz wszystkimi 12 ofertami pod rząd bez wyboru.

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

## 4. Notatki — też CRUD, nie tylko „doklej”

- lista / dodaj / usuń (edycja tekstu na plus)
- endpointy jak w `db/queries.md` (`notes`)
- UI: krótsza lista + „archiwum” albo pin ważnych

---

## 5. Oferty + matche — rozdzielone widoki

**Oferty (swipe):**
- karta, odrzuć / dopasuj
- filtr z pkt. 1
- dane z API, nie z tablicy `jobs[]` w JS

**Moje dopasowania:**
- osobna sekcja / zakładka: lista zaakceptowanych (JOIN z queries)
- możliwość cofnięcia dopasowania

Odrzucenia: na start tylko lokalnie („nie pokazuj znowu”) albo później tabela `rejects` w DB.

---

## 6. UX / layout (bez API)

- zakładki: Profil | CV | Oferty | Dopasowania | Notatki (dashboard mniej „ściany”)
- mobile: duże przyciski swipe
- stany puste: „Brak CV — dodaj pierwsze”, „Brak matchy”
- loading / błąd fetcha („baza niedostępna”)
- `style.css` — dokończyć wygląd (teraz praktycznie pusty)

---

## 7. Auth UX

- komunikaty błędów jaśniejsze (login zajęty, złe hasło)
- nie trzymać hasła w localStorage plaintext (jak pójdzie backend — sesja/token)
- „Zapamiętaj mnie” opcjonalnie (tylko z prawdziwym backendem)

---

## 8. Match score — mądrzej

Teraz: sztywny % przy ofercie.

Pomysł: liczyć z skills aktualnego CV vs `tags` oferty (prosty overlap % na froncie albo w SQL/backendzie).  
Checkboxy filtrów + to CV = spójna historia na obronę.

---

## Sugestia kolejności (żeby nie zabić tematu)

1. Zakładki + filtry ofert (UI)  
2. Odpięcie `jobs[]` → fetch listy ofert (jak backend da endpoint)  
3. CV CRUD jako osobny widok + endpointy  
4. Profil / zmiana danych  
5. Widok „Moje dopasowania”  
6. Liczenie match % z CV  

---

## Mapowanie na DB (żeby front wiedział co wołać)

| Feature front | Tabela / queries |
|---------------|------------------|
| Auth | `users` |
| Profil | `users` (+ ewentualnie nowe kolumny później) |
| CV | `cvs` |
| Notatki | `notes` |
| Oferty + filtry | `job_offers` |
| Dopasuj / lista matchy | `matches` (+ JOIN) |

Szczegóły SQL: `db/queries.md` · opis DB: `db/README.md`.

# JobMatch

Oferty, CV, dopasowanie. Node i Postgres w Dockerze.

```
copy .env.example .env
docker compose up -d
npm install
npm start
```

http://localhost:3001

Z hosta baza jest na 5433, bo 5432 zajmuje lokalny Postgres. SQL z `db/init` leci tylko przy nowym volume. Reset: `docker compose down -v`, potem `up -d`.

Loginy są w `acc.md`. Testy: `npm test`. Plik do importu CV: `docs/CV_TESTOWE.txt`.

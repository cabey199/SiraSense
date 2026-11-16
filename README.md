# SiraSense

SiraSense is a civic road-hazard reporting and risk-prioritization prototype for selected urban areas of Addis Ababa.

## Current implementation slice

The first slice includes a React/Vite map-led dashboard, a responsive reporting form, an administrator review view, an Express REST API, synthetic demonstration hazards, and a corrected PostgreSQL/PostGIS migration. The API is intentionally mock-backed during the first UI slice so the preview can run before a PostgreSQL connection is configured. The API response labels this state as `mock-development-data`.

## Run locally

```bash
npm install
npm run dev
```

The application listens on port 3000. To use PostgreSQL/PostGIS, create a database named `sirasense`, enable PostGIS, apply `database/migrations/001_initial.sql`, then apply `database/seeds/001_demo.sql`.

```bash
cp .env.example .env
npm run db:migrate
npm run db:seed
```

The spatial adapter uses `POSTGRES_URL` only. A generic `DATABASE_URL` supplied by a hosting platform is ignored unless it is explicitly a PostgreSQL URL; this prevents the PostGIS schema from being sent to a MySQL database.

## Important scope note

Seed data is synthetic and exists only for development and demonstrations. The application does not claim AACRA integration or official institutional adoption.

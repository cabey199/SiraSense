# SiraSense

SiraSense is a civic road-hazard reporting and risk-prioritization prototype for selected urban areas of Addis Ababa.

## Current implementation slice

The current slice includes a React/Vite map-led dashboard, interactive Leaflet hazard markers, search and category/status filters, hazard detail pages with transparent priority breakdowns, a responsive citizen report form with manual map-pin placement and browser geolocation, account login/registration, a citizen My Reports view, community confirmations, nearby duplicate candidates, and administrator status updates with review reasons. The Express REST API uses a mock adapter when no PostgreSQL connection is configured, and switches to a transaction-backed PostgreSQL/PostGIS repository when `POSTGRES_URL` is available. The health response identifies the active persistence mode.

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

Without `POSTGRES_URL`, the in-memory development adapter resets when the server restarts. With PostgreSQL configured, users, reports, confirmations, status history, administrator activity, notifications, sensitive-facility proximity, duplicate candidates, and viewport-filtered hazard reads use the database. Report-image storage, citizen notification UI, offline synchronization, and duplicate decision persistence remain open implementation stages.

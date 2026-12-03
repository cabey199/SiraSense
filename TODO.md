# SiraSense TODO

## 1. Foundation and shared contracts

- [x] Create a runnable React/Vite client and Express/TypeScript server in the planned folder structure.
- [x] Add a health endpoint that returns an unauthenticated 2xx response.
- [x] Add shared TypeScript types and Zod contracts for users, hazards, reports, statuses, priorities, and API errors.
- [x] Serve `/manus-routes.json` with the current application page routes.
- [x] Add `.env.example` files and keep secrets out of source control.

## 2. Database and spatial model

- [x] Create PostgreSQL/PostGIS migrations for `users`, `hazards`, `reports`, `report_images`, `report_confirmations`, `report_duplicates`, `sensitive_facilities`, `report_status_history`, `notifications`, `admin_activity_logs`, and `system_settings`.
- [x] Enforce coordinate ranges, severity values, urgency values, valid statuses, unique report confirmations, and spatial indexes.
- [x] Add configurable duplicate radius with an initial value of 25 metres.
- [x] Add synthetic Addis Ababa seed data labelled as development data.
- [x] Add database functions or service queries for nearby candidates, sensitive-facility proximity, and map viewport filtering.
- [x] Add a transaction-backed PostgreSQL repository for users, reports, hazards, confirmations, ownership, status history, activity logs, and notifications when `POSTGRES_URL` is configured.
- [ ] Provision PostgreSQL/PostGIS, apply the migration and seed, configure `POSTGRES_URL`, and verify persistence after restart.

## 3. Authentication and authorization

- [x] Implement registration, login, logout, password hashing, JWT issuance, token verification, and current-user retrieval.
- [x] Enforce citizen, administrator, and super-administrator permissions in backend middleware.
- [x] Ensure protected operations do not rely only on hidden frontend controls.

## 4. Citizen reporting

- [x] Build a report form for category, title, description, severity, urgency, location, GPS accuracy, and photograph.
- [x] Allow manual pin placement when GPS is unavailable or inaccurate.
- [ ] Validate that coordinates are inside the selected Addis Ababa study area.
- [x] Create a report tracking number using a neutral SiraSense format.
- [x] Display the citizen’s own reports and current statuses.

## 5. Hazard map and public views

- [x] Build the Leaflet/OpenStreetMap-ready map with viewport-based hazard loading and a readable local preview layer.
- [x] Display consolidated hazard markers with status/severity styling.
- [x] Build hazard detail and score-breakdown views.
- [x] Provide category, status, severity, and priority filters.

## 6. Duplicate grouping and screening

- [x] Search active hazards/reports of the same category within a 500-metre development candidate radius.
- [x] Let the citizen inspect same-category nearby candidate hazards before deciding whether a signal is distinct.
- [ ] Record duplicate candidates, distances, match status, reviewer, and review note.
- [ ] Add transparent screening flags for repeated text, repeated images, rapid submissions, missing descriptions, and invalid locations.
- [ ] Preserve all original citizen reports when records are consolidated.

## 7. Priority and verification

- [x] Implement the single approved 0–100 priority formula in a shared backend module.
- [ ] Implement the cold-start confirmation baseline consistently with the project document.
- [ ] Recalculate priority when severity, urgency, confirmations, or proximity changes.
- [ ] Show the four score factors and weights to administrators.
- [ ] Use review states so confirmations do not automatically prove verification.
- [x] Record status transitions, administrator activity, and report-owner notifications when PostgreSQL is configured.

## 8. Administration and notifications

- [x] Build the administrator dashboard and review queue.
- [x] Provide administrator status-update actions with a required review reason.
- [ ] Add audit logging for administrator actions.
- [ ] Notify citizens when their report status changes or a duplicate is identified.
- [ ] Add CSV and PDF export for filtered administrative results.

## 9. Offline workflow

- [ ] Save incomplete reports and queued submissions in IndexedDB.
- [ ] Retry uploads and synchronization after connectivity returns.
- [ ] Show pending, synchronized, and failed states clearly.
- [ ] Avoid claiming offline success before the server confirms synchronization.

## 10. Testing and academic evidence

- [ ] Add unit tests for the priority formula, normalization, coordinate validation, and status rules.
- [ ] Add integration tests for authentication, permissions, duplicate queries, confirmations, and report lifecycle.
- [ ] Add usability and responsive checks for ordinary phone and desktop sizes.
- [ ] Add performance checks for spatial duplicate and viewport queries.
- [ ] Capture real implementation screenshots and test results for Chapter Five.
- [ ] Map technical sections into the university’s six required chapters.
- [ ] Prepare each team member’s module explanation and defence questions.

## Current state

- [x] Project workspace initialized.
- [x] Implementation plan written.
- [x] Design direction selected.
- [x] First runnable application slice implemented.
- [x] Database migration and synthetic seed scripts written.
- [x] Typecheck, production build, priority tests, API smoke tests, and visual preview checks completed for the current slice.
- [ ] PostgreSQL provisioning/restart verification, uploads, offline queue, citizen notification UI, duplicate decisions, exports, and the full academic evidence package remain open.

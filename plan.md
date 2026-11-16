# SiraSense Implementation Plan

## Product scope

SiraSense is a responsive web application for crowdsourced road-hazard reporting and risk prioritization in selected urban areas of Addis Ababa. A citizen submits a report, the system screens it, detects nearby possible duplicates, and links reports to a consolidated physical hazard. Administrators review reports, verify hazards, update statuses, and inspect an explainable priority score.

The first implementation will prioritize a credible working core over speculative features. Cloudflare deployment decisions remain deferred until the deployment stage.

## Approved implementation approach

- Frontend: React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod.
- Backend: Node.js, Express.js, TypeScript, REST API, Zod validation, JWT authentication, bcrypt-compatible password hashing.
- Database: PostgreSQL with PostGIS as the target development schema. Spatial operations will be isolated behind repository/service functions so deployment can change later without rewriting application behavior.
- Maps: Leaflet with OpenStreetMap tiles.
- Development uploads: local file storage with metadata in PostgreSQL. Storage is abstracted so it can later move to R2 or another object-storage provider.
- Offline support: IndexedDB queue and retry synchronization after the online core is stable.
- Synthetic seed data: clearly labelled Addis Ababa examples for development and demonstrations. No official AACRA integration or institutional adoption will be claimed.

## Core data model

The design separates a physical hazard from citizen submissions:

- `users`: accounts and roles.
- `hazards`: consolidated real-world road hazards shown on the map.
- `reports`: individual citizen submissions linked to a hazard after duplicate review.
- `report_images`: image metadata and local/object-storage paths.
- `report_confirmations`: one confirmation per user per hazard.
- `report_duplicates`: candidate duplicate relationships and review decisions.
- `sensitive_facilities`: schools, hospitals, transit hubs, and other priority locations.
- `report_status_history`: every status transition with actor and reason.
- `notifications`: user-facing status and duplicate messages.
- `admin_activity_logs`: administrator audit trail.
- `system_settings`: configurable scoring and duplicate-radius settings.

A newly submitted report may have a null `hazard_id` until it is linked to an existing hazard or creates a new one.

## Priority model

The score is a weighted value from 0 to 100:

`P = (S × 0.35) + (U × 0.20) + (Cₙ × 0.25) + (Lₚ × 0.20)`

- `S`: severity, mapped to 25/50/75/100.
- `U`: user-entered urgency from 0 to 100.
- `Cₙ`: normalized independent-confirmation score using the documented cold-start baseline formula.
- `Lₚ`: 100 when a configured sensitive facility is within its buffer; otherwise 50.

The formula will be implemented once in a shared backend module and covered by unit tests. Confirmations can promote a report to administrator review but do not automatically prove verification.

## Build sequence

1. Project foundation, shared types, environment examples, route manifest, and health endpoint.
2. PostgreSQL/PostGIS migration, constraints, indexes, triggers, and synthetic seed data.
3. Authentication, JWT sessions, user roles, and protected middleware.
4. Citizen reporting API and frontend form.
5. Map, hazard list, hazard detail, and tracking views.
6. Duplicate candidate search and review workflow.
7. Priority calculation and explainable score display.
8. Administrator dashboard, screening, verification, status history, and audit logs.
9. Image handling, CSV/PDF export, and notifications.
10. IndexedDB offline queue and synchronization.
11. Tests, diagrams, documentation, and defence evidence.

## Project structure

```text
sirasense/
├── client/              React/Vite frontend
├── server/              Express API and domain services
├── database/            migrations, seeds, and SQL notes
├── shared/              shared TypeScript types and validation contracts
├── docs/                diagrams, API notes, and university chapter mapping
├── public/              PWA assets and manus-routes.json
├── plan.md
├── TODO.md
└── package.json
```

## Design direction

### Considered styles

- Civic operations console (0.06): public-service clarity with strong status signals and map-first workflows.
- Addis street atlas (0.08): cartographic structure with warm local accents and route-like navigation.
- Modern civic utility (0.07): restrained utility design with clear hierarchy and high-contrast action states.

### Chosen style: civic operations console

**Design movement:** civic operations console, combining practical municipal dashboards with an accessible map interface.

**Core principles:** evidence before decoration; urgency is visible but never alarmist; every score has an explanation; citizen and administrator workflows are distinct.

**Color philosophy:** deep ink and warm off-white provide a serious documentation-like base. Signal colors are reserved for hazard severity and status. A distinctive Addis amber is used for active reporting and focus states.

**Layout paradigm:** a map-led workspace with a narrow contextual rail rather than a centered marketing grid. On mobile, the rail becomes a bottom sheet and the map remains the primary orientation surface.

**Signature elements:** severity/status chips with plain-language labels; a score breakdown card showing the four weighted factors; location breadcrumbs using sub-city, woreda, and landmark context.

**Interaction philosophy:** actions show consequence immediately. Duplicate candidates appear before submission is finalized. Priority scores expose their factors instead of hiding behind a single color.

**Animation:** restrained transitions under 180ms for panels, markers, and status changes. No decorative motion; use pulsing only for newly reported or critical hazards and respect reduced-motion preferences.

**Typography:** Inter for interface text and IBM Plex Mono for tracking numbers, coordinates, and technical values. Use strong size contrast for page titles and compact labels for operational metadata.

**Brand essence:** a practical Addis road-safety signal layer for citizens and decision-makers; grounded, transparent, useful.

**Brand voice:** direct, respectful, and specific. Example lines: “Report what you see. Help others find it.” and “This score shows why the hazard is prioritized.”

**Wordmark/mark:** a compact location-pin mark split by a road-line motif, paired with the SiraSense wordmark.

**Signature brand color:** Addis amber `#E3A72F`, used sparingly for primary reporting actions and active map focus.

## Scope boundaries

The first release will not claim official road-authority integration, automated engineering diagnosis, emergency dispatch, city-wide coverage, or fully autonomous AI moderation. Real-world institutional workflows can be recommended as future work after evaluation.

# GoEase repository guidance

## Context

Read the current task, [README.md](README.md), [the source index](docs/README.md), and [the decision log](docs/DECISIONS.md) before changing behavior or design.

- The approved [Commercial V1 PRD v0.4.1](docs/GoEase-Commercial-V1-PRD-v0.4.1-approved.md) governs business requirements, scope, and acceptance criteria.
- The approved [UX Information Architecture v0.5](docs/GoEase-UX-Information-Architecture-v0.5-approved.md) governs navigation and user flows. Follow the approved entries and review the [decision log](docs/DECISIONS.md) for conflicting statuses and open questions. Obtain an explicit owner decision before work that depends on those items.
- The approved [Brand & Design Foundation](Figma/brand/DESIGN.md) governs visual design. Keep the approved palette, typography and G logo unless the owner approves a change.
- Verify current technical behavior against code, contracts, tests and configuration. Derive desired business behavior from the approved product sources and recorded owner decisions.
- Work within the approved scope. Do not add features, roles or modules based on legacy documents, historical Git material, prototypes, or existing code. Historical retrieval is for explicit maintenance or recovery requests.
- Record each approved business-rule change and its approval source in [docs/DECISIONS.md](docs/DECISIONS.md). Mark proposals as pending until the owner approves them.

The owner approved React + Vite + TypeScript + Tailwind CSS for the frontend and Express + TypeScript for the backend in a modular monolith. PostgreSQL is the primary database, PostGIS supports geospatial use cases, and JSONB is available for appropriate flexible data. Use DBeaver for database management and localhost for local development. See the [database technology decision](docs/DECISIONS.md#postgresql-cho-goease-clean-rebuild). Keep this stack and the current repository unless the owner explicitly requests a change. Do not import code from the old GoEase repository. Keep npm workspaces, one `package-lock.json`, and local web/API through `npm run dev`.

Database Foundation uses `GOEASE_DATABASE_URL` to connect to PostgreSQL and check database readiness. The API liveness probe also works without a database connection. Defer PostgreSQL schema design and ORM selection to the relevant follow-up tasks. Preserve the legacy MongoDB service and its data.

## Git workflow

- Keep three branches during the rebuild. Develop exclusively on `nyan`, retain `develop` at the rebuild baseline, and keep `main` unchanged until release.
- After the project owner accepts a task, review the Git diff, run the relevant local checks, commit only that task, push to `origin/nyan`, and update progress.
- Do not create per-task feature branches or pull requests, merge into `develop` automatically, push to `main`, force-push, or rewrite Git history.
- Open a pull request from `nyan` into `develop` only after the entire new GoEase version is complete and accepted by the project owner.

## Working agreement

- Backend uses feature modules and layered architecture. Read [backend architecture](docs/backend-architecture.md). Register module routes through its public index. Controllers handle HTTP, services own use cases and transaction orchestration, repositories own SQL. Keep infrastructure independent of modules and avoid importing another module's private implementation.

- For approved business-rule changes, update the related requirement identifiers, schemas, data dictionaries, contracts and tests as applicable. Distinguish planned checks and schemas from implemented behavior.
- Complete the authorized task in small, reviewable changes. Make routine implementation choices without repeatedly asking for permission.
- Keep one web application and one Express API. Organize server code by features as they are implemented. Add abstractions when there is a real consumer or concrete need.
- Keep business rules, authorization, provider secrets, quotas, and payment verification on the server. Derive ownership from the authenticated identity, never from a trusted client-supplied owner ID.
- Keep API request/response contracts independent of React, the DOM, and persistence implementation details. Never import server models or private configuration into shared/client code.
- Use TypeScript strict mode, runtime input validation, a consistent error response, one package manager, and one lockfile. Pin compatible runtime/tool versions when scaffolding.
- Commit environment-variable examples with safe placeholders. Keep real credentials, database files, dumps, tokens, and personal data out of git and logs.
- Keep loading, empty, failure, and retry behavior usable. A failure in an external provider must not be reported as successful AI generation or confirmed payment. Label development fixtures clearly.
- Model money/order history independently from editable itineraries when commerce is implemented. Do not infer a booking or payment state model before that BR is established.

## Frontend feature structure

Organize each new React feature under `client/src/features/<feature-name>/`. Create the relevant subdirectories as soon as the feature has code for them, even when a directory starts with one file.

- `pages/` holds feature screens registered in the router. Use matching names such as `discover-page.tsx` and `DiscoverPage`.
- `components/` holds UI components owned by the feature.
- `api/` holds feature-specific HTTP functions.
- `hooks/` holds custom React hooks for feature state, effects, or interaction flows.
- `utils/` holds pure feature helpers that have been extracted from pages, components, or hooks.

Create directories for code the feature actually needs. Keep component-local state and trivial logic close to their consumer. Put cross-feature code in `client/src/shared/` once multiple features use it. Keep app-wide status pages such as the 404 and route error pages in `client/src/pages/`, and register routes in `client/src/app/router.tsx`.

Use [Identity](client/src/features/identity/) as the reference for this structure.

## Verification and handoff

Run the relevant checks available in the repository. Check package scripts and their targets before running commands that write to a database, call an external provider, or change deployment state.

Prioritize checks for persisted data, ownership boundaries, invalid inputs, and provider failures. Add focused tests for real behavioral risks; documentation-only changes do not require application tests.

At handoff, state what changed, what was actually verified, and what remains unavailable or unverified. Update the relevant documentation when behavior or setup changes. Never claim a command, migration, deployment, or live provider test succeeded without observing it.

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

- Follow the mandatory [Backend Architecture & Engineering Rules](#backend-architecture--engineering-rules) below and read [backend architecture](docs/backend-architecture.md) for the current implementation.

- For approved business-rule changes, update the related requirement identifiers, schemas, data dictionaries, contracts and tests as applicable. Distinguish planned checks and schemas from implemented behavior.
- Complete the authorized task in small, reviewable changes. Make routine implementation choices without repeatedly asking for permission.
- Keep one web application and one Express API. Organize server code by features as they are implemented. Add abstractions when there is a real consumer or concrete need.
- Keep business rules, authorization, provider secrets, quotas, and payment verification on the server. Derive ownership from the authenticated identity, never from a trusted client-supplied owner ID.
- Keep API request/response contracts independent of React, the DOM, and persistence implementation details. Never import server models or private configuration into shared/client code.
- Use TypeScript strict mode, runtime input validation, a consistent error response, one package manager, and one lockfile. Pin compatible runtime/tool versions when scaffolding.
- Commit environment-variable examples with safe placeholders. Keep real credentials, database files, dumps, tokens, and personal data out of git and logs.
- Keep loading, empty, failure, and retry behavior usable. A failure in an external provider must not be reported as successful AI generation or confirmed payment. Label development fixtures clearly.
- Model money/order history independently from editable itineraries when commerce is implemented. Do not infer a booking or payment state model before that BR is established.

## Backend Architecture & Engineering Rules

Use **Modular Monolith + Layered Architecture**, organized module-first. Every new business module must live in `server/src/modules/<module-name>/` and follow this convention:

```text
modules/<module-name>/
  index.ts                 # Controlled public interface and composition
  <module-name>.bootstrap.ts # Optional module CLI/composition
  controllers/             # HTTP request/response adapters
  services/                # Use cases and transaction orchestration
  repositories/            # SQL and persistence
  routes/                  # Endpoints and middleware composition
  validations/             # Input validation and normalization
  types/                   # Internal module types
  rules/                   # Business policies and invariants
  providers/               # External service integrations
  security/                # Module-specific security mechanisms
  middleware/              # Module-specific HTTP middleware
  seeds/                   # Module seed logic
```

Create only subpackages with real consumers. Put each business file in its responsibility subpackage; never keep controllers, services, repositories, routes and validation flat at module root. The root may contain only the public entry point, module composition/bootstrap, or another module-level file with a documented reason. Use kebab-case module/file names and responsibility suffixes such as `place.controller.ts`, `customer.service.ts`, `google.provider.ts` and `discovery.rules.ts`; avoid ambiguous names such as `misc`, `manager` or `handler`.

- Enforce the dependency direction `routes → controllers → services → repositories → database infrastructure`. Compose concrete dependencies in the module entry point/composition, not inside controllers or routes. Routes declare endpoints and middleware order; controllers translate HTTP and call services. Neither may query SQL, call repositories directly, or own complex business workflows.
- Services own business use cases and coordinate atomic transactions through repositories. They may call module rules and providers, but must not depend on Express Request/Response. Repositories own queries and persistence operations; they must not depend on services, controllers or routes or orchestrate business workflows. Keep complex policies in `rules/`, preferably as pure functions independent of HTTP and database access.
- Every module must have a controlled `index.ts`. App composition and other modules must use that public interface. Export only required services, facades, contracts or entry points; never expose repositories or indiscriminately re-export internals. Use direct file imports within a module, not its own public barrel. Prevent circular dependencies. A cross-module use case must have one owning module and use other modules' public interfaces, without querying their tables or importing private code.
- `config/` contains environment parsing, configuration and validation only. `infrastructure/` contains database connections, logging, migration execution and technical adapters with actual consumers. `shared/` contains domain-neutral code used across features, with subpackages created on demand. None may depend on business modules; do not move domain logic into shared or infrastructure.
- Organize by business capability, not user role. Admin catalog belongs to Discovery, account administration to Identity and offer administration to Rewards when implemented. Administration may own only appropriate system-wide administration or aggregate coordination. Add modules/submodules only for authorized, cohesive business scope from the approved PRD and task; do not pre-create future modules or expand product scope.
- Place business tests in `server/test/modules/<module-name>/`, infrastructure tests in `server/test/infrastructure/` and reusable test utilities in `server/test/helpers/`. Update imports, recursive test discovery and browser/CLI helper paths when moving files. Preserve existing assertions and coverage; never delete or skip tests to obtain a pass. Add focused tests for real behavioral risks such as transaction rollback, ownership and provider failures.
- Clean `server/dist/` before every backend build using a cross-platform command, including Windows. Keep generated output ignored, never edit generated JavaScript, and verify source/build entry points, production start, migration and seed paths. Keep compiler configuration unchanged unless the task requires a change; a fresh checkout must build without stale artifacts.
- Keep migrations in `server/migrations/`, seed data in `server/seed/` and module seed logic in `seeds/`. Never edit applied migration SQL, alter schema, reset data or use destructive commands for a structural refactor. Preserve transaction semantics and the legacy MongoDB data. Database tests must use an explicitly selected local `_test` database and isolated test-owned schemas; cleanup may remove only resources those tests created.
- For every backend change, inspect script targets before running them and run the applicable typecheck, lint, tests and clean build. Review module boundaries/cycles and the diff for API, authorization, schema and frontend regressions. Changes to composition or paths also require runtime startup and affected source/compiled CLI verification. Database acceptance requires actual integration tests with no skips; report missing dependencies and unperformed checks explicitly. Keep migration/seed verification away from application data.
- Use the existing stack and simple concrete functions/classes. Do not introduce microservices, full Clean/Hexagonal/Tactical DDD, CQRS, event sourcing, brokers, generic base repositories/services, unnecessary DI frameworks, speculative interfaces, empty folders, or framework/ORM/database migrations. Add abstractions only for a concrete need, and preserve business behavior/contracts during structural refactoring.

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

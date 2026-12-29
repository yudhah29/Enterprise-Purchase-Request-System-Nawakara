# Architecture and decisions

Procura is a small same-origin web application: an Express HTTP layer serves a static JavaScript frontend and a JSON API. The service layer owns authorization, validation, money calculations and workflow transitions. SQLite stores users, sessions, purchase requests, items and audit entries. This keeps installation short and business rules easy to locate for a 3–4 hour assessment.

```mermaid
flowchart LR
  UI[HTML / CSS / browser JS] -->|Cookie + CSRF / JSON| HTTP[Express routes and middleware]
  HTTP --> Auth[Session / role policy]
  HTTP --> Service[Purchase request service]
  Auth --> DB[(SQLite)]
  Service -->|Atomic transaction| DB
  Migration[Versioned SQL migrations] --> DB
```

## Data model

```mermaid
erDiagram
  users ||--o{ sessions : authenticates
  users ||--o{ purchase_requests : requests
  users ||--o{ approval_history : acts
  purchase_requests ||--o{ request_items : contains
  purchase_requests ||--|{ approval_history : records
```

The ordered SQL files in `migrations/` define the authoritative schema. `001_initial.sql` creates strict tables, foreign keys, unique request numbers, checks for roles/status/amount ranges, indexed relationships and an immutable history table. `002_allow_zero_price.sql` allows zero prices to match the reference simulator, preserving existing items and their identifiers. `schema_migrations` records applied SQL files; each migration is transactional.

## Workflow and transaction boundary

```mermaid
stateDiagram-v2
  [*] --> DRAFT: Create
  DRAFT --> DRAFT: Edit by owner
  DRAFT --> SUBMITTED: Owner submits with items
  SUBMITTED --> APPROVED: Other manager approves
  SUBMITTED --> REJECTED: Other manager rejects with reason
  APPROVED --> [*]
  REJECTED --> [*]
```

Every write opens `BEGIN IMMEDIATE` before reading status/version. SQLite reserves the writer lock; another connection waits up to 5 seconds. In that transaction, the service checks actor policy and the client version, updates the request with `WHERE id = ? AND version = ? AND status = ?`, then inserts audit history. If either write fails, `ROLLBACK` restores both. Draft editing also replaces its items inside that transaction.

Versions prevent stale browser tabs from overwriting or deciding outdated data. Locks plus conditional updates ensure that two approval attempts cannot both succeed. Tests send simultaneous HTTP decisions and assert one 200, one 409, and exactly one final decision record. The HTTP test runs against the single-process deployment used here; a dedicated multi-process contention/load test is future work. SQLite is a single-writer database, so high-throughput deployments should move to PostgreSQL and retain equivalent transaction and conditional-update semantics.

Audit failure is tested using a temporary database trigger that aborts history insertion. There is no exposed failure-injection API in the running app.

## Confirmation UX

The table exposes approve/reject only to managers for another user's Submitted request. Both table and detail actions share one accessible native dialog with a request summary and a required rejection reason. The same confirmation helper covers save, submit, logout, removing draft items and discarding unsaved changes. Opening or canceling a modal sends no mutation. Escape cancels before processing; while a mutation is pending, cancellation and repeated submission are disabled. Recoverable errors stay in the dialog with the comment intact; stale decisions close the dialog and reload current data for another review. This UI safeguard complements the server's authorization and version checks.

## Input interactions

The editor focuses purpose when opened and the new item's name when adding a row, using quantity 1 and price 0 as defaults. Inline validation and live previews update existing DOM nodes so typing does not lose focus. Invalid lines show a dash, while valid rows contribute to the preview total. Enter navigates item fields without submitting the form; invalid fields retain focus. Save focuses the first invalid field before opening confirmation. After item deletion, focus moves to a neighboring row or the add button; a canceled dialog restores the initiating control. Rejection dialogs focus their mandatory reason. Empty drafts show an explicit hint. These behaviors are exercised through browser keyboard/focus checks.

## Money and totals

All currency is IDR without fractional rupiah; quantity is an integer. Integer arithmetic avoids binary floating-point rounding. Bounds keep multiplication/sums within JavaScript safe integers and SQLite integer limits. Browser totals are previews; the server computes stored request totals from validated item quantity/price, while SQLite generates each line total. Clients cannot set their identity, status, total or audit data.

This assumes one currency, no tax, shipping, discounts, exchange rates or fractional units. If those become requirements, introduce explicit rounding rules and decimal/minor-unit representations appropriate to each currency rather than silently accepting floats.

## Authorization and session design

| Operation      | Employee       | Manager                                     |
| -------------- | -------------- | ------------------------------------------- |
| Create         | Own draft      | Own draft                                   |
| List/detail    | Own only       | All                                         |
| Edit/submit    | Own draft only | Own draft only                              |
| Approve/reject | Never          | Submitted request belonging to someone else |

Authentication uses a random opaque cookie; only its SHA-256 digest is stored server-side. Passwords use scrypt with a random salt. Authentication queries use a dummy password hash for unknown accounts. Sessions expire after 8 hours and are revoked at logout. CSRF tokens are separate random values read through the same-origin API and held in browser memory. Cookies are HttpOnly/SameSite=Strict and Secure in production. No role picker can grant permissions: demo buttons only populate a login form.

The API checks authorization on each read and write, enforces a 100 KB JSON limit, uses parameterized SQL, rejects cross-origin writes and rate-limits failed login attempts per IP. Helmet supplies browser security headers. Dynamic HTML values are escaped; no user-supplied HTML is rendered.

## Assumptions and trade-offs

- **Simple UI without a framework.** Small enough for readable vanilla JavaScript; no build pipeline needed. DOM rendering is centralized in `public/app.js`. For a larger app, component boundaries and TypeScript would help.
- **Synchronous SQLite.** Short transactions simplify consistency. Database operations and password verification block the event loop; acceptable for a local assessment with small data, unsuitable for high concurrency without further work.
- **One approval stage.** Any manager may decide another user's submitted request. Department, spending threshold and delegation policies are outside this assessment.
- **No resubmission.** Approved/Rejected are terminal; a new request is required after rejection. Records are not deleted.
- **Draft without items is allowed.** This supports saving work in progress; submit rejects it.
- **Positive whole quantities; nonnegative whole prices.** Free items are allowed as in the assessment simulator; fractions and negative adjustments are not modeled.
- **Request date is user-selected.** Valid calendar dates may be past or future; audit timestamps come from the server in UTC.
- **Random request identifiers.** Readable year-prefixed random numbers avoid sequence race management; a unique constraint prevents duplicates. Numbers are identifiers, not an accounting sequence.
- **Bounded list.** Returns latest 200 authorized requests; client search/filter covers those records. Pagination and server-side search are future work.
- **No role/user management.** Demo accounts are explicitly seeded. User names/emails and role snapshots in history are resolved from the users table; role changes and historical identity snapshots would need a migration if user management is added.
- **Audit records actions and comments.** It does not store a full before/after copy of every draft revision. These snapshots would be useful for stricter compliance requirements.
- **No idempotency key for creation.** UI disables repeated submissions, but a client retry after a lost create response can create another draft. Idempotency keys are future work; unique request numbers do not deduplicate intent.
- **No attachments, email notifications, procurement execution or budget module.** Focus remains the requested workflow.

## Deployment considerations

Default bind is loopback for local evaluation. Production requires HTTPS, proper user provisioning, a persistent database volume and backup/restore strategy. Set `NODE_ENV=production` only with HTTPS; Secure cookies will not work over plain HTTP. The in-memory rate limiter resets on restart, and no reverse proxy is trusted by default. A multi-instance deployment needs a shared limiter, reviewed trusted proxy/Origin settings and a server database. SQLite storage/lock failures currently return a generic 500 after rollback; busy-lock retries or a specific 503 mapping can be added for higher contention. Login generates a new session; other existing sessions remain valid until logout/expiry. Account-wide session revocation is not implemented.

Demo seed is deliberately blocked in production. Development `.env`, SQLite files, `node_modules` and logs are excluded from Git.

# Architecture overview and technical assumptions

Procura uses Angular standalone components and Reactive Forms for the web frontend, Spring Boot REST controllers for the API, Spring Security for the request authentication pipeline, and SQLite through Spring JDBC for persistence. Purchase-request rules are concentrated in a transactional service. Liquibase manages schema upgrades. A production Angular build is packaged inside the executable Spring Boot JAR, keeping the deployment same-origin and easy to run.

```mermaid
flowchart LR
  Angular[Angular components / Reactive Forms] --> Client[ApiService / HttpClient]
  Client -->|JSON + cookie + CSRF header| Security[Spring Security filter chain]
  Security --> Controller[REST controller / Bean Validation]
  Controller --> Service[RequestService / Transactional]
  Service --> JDBC[JdbcTemplate]
  JDBC --> DB[(SQLite)]
  Liquibase[Liquibase migrations] --> DB
```

## Component responsibilities

- `LoginComponent`: credentials and demo-account selection.
- `RequestListComponent`: authorized requests, dashboard counts, local search/status filters and table actions.
- `RequestDetailComponent`: items, status, decision controls and audit timeline.
- `EditorComponent`: typed API payloads, Reactive Forms/FormArray, item validation, preview totals and keyboard/focus behavior.
- `ConfirmationComponent` + service: one reusable confirmation flow, cancellation and busy/error states.
- `ApiService`: HttpClient requests, current actor and CSRF header. Angular interpolation renders user data without manually assembling HTML.
- `ApiController`: resource-oriented endpoints and validated DTOs.
- `RequestService`: ownership/role checks, workflow, totals, version checks and atomic writes.
- `AuthService`: password verification and persisted opaque sessions.

## Data model

```mermaid
erDiagram
  users ||--o{ sessions : authenticates
  users ||--o{ purchase_requests : requests
  users ||--o{ approval_history : acts
  purchase_requests ||--o{ request_items : contains
  purchase_requests ||--|{ approval_history : records
```

SQL migrations in `backend/src/main/resources/db/` define strict tables, foreign keys, unique request numbers, generated item subtotals, amount bounds, indexes and immutable-history triggers. The Liquibase baseline skips table creation when migrating an existing Node database. Subsequent change sets preserve item IDs and audit entries. New users receive BCrypt hashes; existing scrypt hashes are verified with their original parameters, so migration does not require resetting passwords.

## Workflow and E1–E6

```mermaid
stateDiagram-v2
  [*] --> DRAFT: Create
  DRAFT --> DRAFT: Owner edits
  DRAFT --> SUBMITTED: Owner submits with items
  SUBMITTED --> APPROVED: Another manager approves
  SUBMITTED --> REJECTED: Another manager rejects with reason
  APPROVED --> [*]
  REJECTED --> [*]
```

| Edge case                | Enforcement                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| E1 Empty submit          | Service returns 422 `EMPTY_ITEMS`; empty drafts may be saved.                              |
| E2 Unauthorized approval | Actor comes from session; only a manager other than the owner may decide.                  |
| E3 Final status          | Current state checked inside the same transaction; valid repeated decisions return 409.    |
| E4 Tampered total        | Server derives totals from validated quantity/price; client totals and status are ignored. |
| E5 Concurrent decisions  | Version + conditional update + SQLite IMMEDIATE transaction allow one winner.              |
| E6 Audit failure         | Status/items/history share `@Transactional`; failure rolls back the entire mutation.       |

Spring's transaction manager disables JDBC autocommit; the SQLite driver is configured to begin IMMEDIATE transactions. A writer acquires its reservation before reading status/version. Other writers wait up to five seconds, then observe the committed state or fail without partially committing. Conditional updates still require the expected version and state. Tests execute two HTTP decisions on different threads/connections and assert one 200, one 409, and one final audit row.

Audit-failure tests install temporary aborting triggers in an isolated database. There is no failure-injection endpoint in the application. History triggers prevent normal SQL UPDATE/DELETE; a database administrator who can modify schema is outside this audit protection boundary.

## Authorization and session design

| Operation      | Employee       | Manager                           |
| -------------- | -------------- | --------------------------------- |
| Create         | Own request    | Own request                       |
| List/detail    | Own only       | All                               |
| Edit/submit    | Own draft only | Own draft only                    |
| Approve/reject | Never          | Another owner's Submitted request |

An opaque random session token is stored in an HttpOnly/SameSite=Strict cookie; only its SHA-256 digest is stored in SQLite. Sessions expire after eight hours and are revoked at logout. A separate persisted CSRF token is required on authenticated writes, and Origin is checked. Spring Security's filter chain loads the actor and authorities for each request. Standard HTTP sessions, form login and Basic authentication are disabled because the application retains the existing database-session API. Built-in CSRF is disabled only in favor of the explicit persisted-session CSRF check in the filter; CSRF enforcement remains active.

Login failures are rate-limited per IP. Passwords use BCrypt, with read compatibility for legacy scrypt. Requests use parameterized SQL, DTO validation and strict integer JSON binding. Production enables Secure cookies and requires HTTPS. The Angular development origin is explicitly permitted for the local proxy; production origins must be configured for the deployment.

## Money and input behavior

Currency is whole IDR and quantity is an integer. Price zero is allowed, matching the assessment simulator. Individual and grand totals are bounded at Rp1 trillion. Java long arithmetic stays within range for the allowed quantity/price bounds, avoiding floating-point money rounding. SQLite generates line totals; server calculations determine request totals. Client totals are previews only.

Reactive Forms owns input state and validity. Stable FormArray controls preserve focus while totals update. New rows focus their name with defaults quantity 1 and price 0. Enter navigates item inputs rather than submitting; invalid inputs retain focus. Save marks errors and focuses the first invalid field. Confirmed removal restores focus to a neighboring row or the add button; canceled actions retain data. Required rejection reasons receive initial focus.

## Assumptions and trade-offs

- One approval stage; any manager may decide another user's submitted request. No departmental/amount-based routing.
- Approved and Rejected are terminal. A rejected need requires a new request; resubmission is deliberately omitted.
- Drafts may have zero items; submit requires at least one. Zero total is valid if actual zero-priced items exist.
- One currency, whole rupiah and whole units; no tax, shipping, discounts, attachments or budget module.
- Request dates may be past/future valid calendar dates. Audit time comes from the server in UTC; UI displays WIB.
- Request numbers are year-prefixed random identifiers protected by a unique constraint, not accounting sequences.
- SQLite was retained to preserve the existing database and simplify local setup. JDBC SQL makes locking, generated columns and migration compatibility explicit; JPA/Hibernate is not used.
- SQLite supports one writer. This is suitable for an assessment; larger deployments should use PostgreSQL/MySQL and equivalent transactional/version checks. High-contention lock errors currently return generic 500 after rollback.
- Listing is limited to 200 newest authorized requests; search/filter operate on that bounded set. Server pagination is future work.
- Navigation is component state; refreshing returns to the list. URL-based Angular routing is future work.
- No user administration/registration. Fixture accounts are for local demo; production requires trusted provisioning and a separate database.
- History records actions/comments, not full before/after draft snapshots. Actor names/roles are resolved from the users table, so historical identity snapshots would be needed if user management is added.
- No creation idempotency key. UI prevents duplicate clicks, but a client retry after a lost create response may create another draft. Idempotency keys are future work.
- Login rate limiting is in process memory and resets on restart; multi-instance deployment needs shared rate limiting and reviewed proxy settings.
- Existing sessions may remain active until expiry; logout revokes the current session, not every session belonging to the account.

## Validation and deployment limits

JUnit integration tests use real SQLite, MockMvc and Spring Security; browser smoke checks run the packaged Angular/Spring Boot application. These verify functional behavior, not load capacity or every browser/OS. Deployment requires HTTPS, persistent storage, backup/restore, real account provisioning and monitoring. The default demo profile must not be used for public production deployment. The production profile disables fixture seeding and sets Secure cookies, but existing demo accounts in a reused database are not automatically deleted.

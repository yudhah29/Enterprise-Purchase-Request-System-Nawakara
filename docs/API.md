# API documentation

Base URL: `http://127.0.0.1:3000/api`. JSON requests and responses, except logout (204). The browser and API share one origin. All timestamps are UTC ISO 8601; the UI displays WIB. Request dates are date-only `YYYY-MM-DD`. Monetary values are integer IDR.

## Authentication and errors

Login establishes an opaque, 8-hour session in an HttpOnly, SameSite=Strict cookie (`pr_session`). The API returns a separate `csrf_token`. Send the cookie on subsequent requests and `X-CSRF-Token` on every authenticated mutation. Production sets the cookie Secure, requiring HTTPS. `GET /auth/me` restores user identity and CSRF token after a reload. User ID and role are always loaded from the server session, never trusted from request bodies.

Successful responses: `{ "data": ... }`.

Errors:

```json
{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "Request telah berubah. Muat ulang sebelum melanjutkan."
  }
}
```

| HTTP | Meaning                                                       |
| ---- | ------------------------------------------------------------- |
| 200  | Successful read/update/transition/login                       |
| 201  | Draft created                                                 |
| 204  | Logged out                                                    |
| 400  | Invalid JSON                                                  |
| 401  | Invalid credentials, absent or expired session                |
| 403  | Role/ownership violation, CSRF failure, cross-origin mutation |
| 404  | Unknown resource or resource hidden from employee             |
| 409  | Stale version or invalid state transition                     |
| 413  | Request body exceeds 100 KB                                   |
| 422  | Input validation failed                                       |
| 429  | Too many login failures (10 per IP / 15 minutes)              |
| 500  | Unexpected persistence failure; transaction rolled back       |

## Endpoints

| Method | Endpoint                | Access / behavior                                                     |
| ------ | ----------------------- | --------------------------------------------------------------------- |
| GET    | `/health`               | Public health response                                                |
| POST   | `/auth/login`           | Public; email + password                                              |
| GET    | `/auth/me`              | Current authenticated identity and CSRF token                         |
| POST   | `/auth/logout`          | Revoke current session, clear cookie                                  |
| GET    | `/requests`             | Employee: own requests; manager: all; newest first, max 200           |
| POST   | `/requests`             | Create own draft                                                      |
| GET    | `/requests/:id`         | Header + items + chronological audit history                          |
| PUT    | `/requests/:id`         | Replace own draft fields and items; requires current version          |
| POST   | `/requests/:id/submit`  | Owner only; Draft → Submitted; at least one item                      |
| POST   | `/requests/:id/approve` | Manager, other owner's request; Submitted → Approved                  |
| POST   | `/requests/:id/reject`  | Manager, other owner's request; Submitted → Rejected; reason required |

List filtering and search happen in the browser over this bounded authorized result set. There is no public registration or user-management endpoint.

### Login

```http
POST /api/auth/login
Content-Type: application/json

{"email":"yudha@example.com","password":"Employee123!"}
```

```json
{
  "data": {
    "id": 1,
    "name": "Yudha Anggoro",
    "email": "yudha@example.com",
    "role": "EMPLOYEE",
    "csrf_token": "<random CSRF token>"
  }
}
```

### Create / edit draft

```http
POST /api/requests
Cookie: pr_session=<session cookie>
X-CSRF-Token: <csrf_token returned by login>
Content-Type: application/json

{
  "purpose": "Perlengkapan tim Engineering",
  "request_date": "2026-12-29",
  "items": [
    {"name": "Monitor", "quantity": 2, "unit_price_rupiah": 2750000},
    {"name": "Keyboard", "quantity": 2, "unit_price_rupiah": 650000}
  ]
}
```

For editing, `PUT /requests/:id` accepts the same complete body plus `"version": 1` (or the current version). Partial PATCH is not supported. Empty `items: []` is valid for a draft. A create always starts at version 1; every edit or transition increments it.

Constraints:

- `purpose`: nonblank string, max 500 characters.
- `request_date`: real calendar date in ISO date-only format. Past/future dates are allowed.
- `items`: array of 0–100 items; at least 1 at submit time.
- `name`: nonblank, max 150 characters.
- `quantity`: integer 1–1,000,000.
- `unit_price_rupiah`: integer 0–1,000,000,000,000. Zero-priced items are allowed, matching the reference simulator.
- Grand total and every line total must be ≤ 1,000,000,000,000.
- Client-supplied totals, status, requester, number, history, and creation timestamps are ignored.

### Detail response

Create, edit, submit, approve and reject return the same structure as detail:

```json
{
  "data": {
    "id": 6,
    "number": "PR-2026-123ABC456DEF",
    "requester_id": 1,
    "requester_name": "Yudha Anggoro",
    "requester_email": "yudha@example.com",
    "request_date": "2026-12-29",
    "purpose": "Perlengkapan tim Engineering",
    "status": "DRAFT",
    "total_rupiah": 6800000,
    "version": 1,
    "created_at": "2026-12-29T12:00:00.000Z",
    "updated_at": "2026-12-29T12:00:00.000Z",
    "items": [
      {
        "id": 10,
        "request_id": 6,
        "name": "Monitor",
        "quantity": 2,
        "unit_price_rupiah": 2750000,
        "line_total_rupiah": 5500000
      },
      {
        "id": 11,
        "request_id": 6,
        "name": "Keyboard",
        "quantity": 2,
        "unit_price_rupiah": 650000,
        "line_total_rupiah": 1300000
      }
    ],
    "history": [
      {
        "id": 15,
        "request_id": 6,
        "actor_id": 1,
        "actor_name": "Yudha Anggoro",
        "actor_role": "EMPLOYEE",
        "action": "CREATED",
        "comment": "",
        "occurred_at": "2026-12-29T12:00:00.000Z"
      }
    ]
  }
}
```

Numbers above are illustrative. Request numbers use date year + 12 random hexadecimal characters, protected by a unique constraint. List returns request headers plus `requester_name` and `item_count`; items/history are only included in detail.

### Transitions

```http
POST /api/requests/6/submit
Content-Type: application/json
Cookie: pr_session=<employee session>
X-CSRF-Token: <employee CSRF token>

{"version":1,"comment":"Untuk anggota tim baru."}
```

After submitting, version becomes 2. Using a manager's session:

```http
POST /api/requests/6/approve
Content-Type: application/json
Cookie: pr_session=<manager session>
X-CSRF-Token: <manager CSRF token>

{"version":2,"comment":"Sesuai anggaran."}
```

Alternatively, reject with a mandatory nonblank `comment`:

```json
{ "version": 2, "comment": "Anggaran belum tersedia." }
```

Comments are optional for submit/approve and max 1,000 characters for every transition. Final statuses cannot be changed, resubmitted, or edited. When a mutation returns 409, fetch the latest detail and review it before attempting a new action. The UI reloads stale decision data automatically and does not retry the decision blindly.

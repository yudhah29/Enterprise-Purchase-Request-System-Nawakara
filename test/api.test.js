import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../src/database.js";
import { hashPassword } from "../src/auth.js";
import { createApp } from "../src/app.js";

const password = "TestPassword123!";
const hash = hashPassword(password);
const draft = (extra = {}) => ({
  purpose: "Perangkat engineering",
  request_date: "2026-12-29",
  items: [{ name: "Monitor", quantity: 2, unit_price_rupiah: 2750000 }],
  ...extra,
});

async function fixture(t) {
  const db = openDatabase();
  const insert = db.prepare(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)",
  );
  insert.run(1, "Employee One", "employee@test.local", hash, "EMPLOYEE");
  insert.run(2, "Manager One", "manager@test.local", hash, "MANAGER");
  insert.run(3, "Other Employee", "other@test.local", hash, "EMPLOYEE");
  insert.run(4, "Manager Two", "manager2@test.local", hash, "MANAGER");
  const app = createApp(db, { logger: { error() {} } });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  async function client(email) {
    let cookie = "",
      csrf = "";
    const call = async (method, path, body, headers = {}) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          "X-CSRF-Token": csrf,
          ...headers,
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (response.headers.get("set-cookie"))
        cookie = response.headers.get("set-cookie").split(";")[0];
      const result = response.status === 204 ? null : await response.json();
      if (result?.data?.csrf_token) csrf = result.data.csrf_token;
      return { status: response.status, ...result, headers: response.headers };
    };
    if (email)
      assert.equal(
        (await call("POST", "/auth/login", { email, password })).status,
        200,
      );
    return call;
  }
  return { db, client };
}

test("authentication is required and invalid credentials are rejected", async (t) => {
  const { client } = await fixture(t);
  const anonymous = await client();
  assert.equal((await anonymous("GET", "/requests")).status, 401);
  const invalid = await anonymous("POST", "/auth/login", {
    email: "employee@test.local",
    password: "wrong",
  });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.error.code, "INVALID_CREDENTIALS");
});

test("server computes integer totals and ignores client-supplied totals and identity", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const result = await employee(
    "POST",
    "/requests",
    draft({ total_rupiah: 1, requester_id: 2, status: "APPROVED" }),
  );
  assert.equal(result.status, 201);
  assert.equal(result.data.total_rupiah, 5500000);
  assert.equal(result.data.items[0].line_total_rupiah, 5500000);
  assert.equal(result.data.requester_id, 1);
  assert.equal(result.data.status, "DRAFT");
  assert.equal(result.data.history[0].action, "CREATED");
});

test("empty draft can be saved but cannot be submitted", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const { data: r } = await employee("POST", "/requests", draft({ items: [] }));
  const result = await employee("POST", `/requests/${r.id}/submit`, {
    version: 1,
  });
  assert.equal(result.status, 422);
  assert.equal(result.error.code, "EMPTY_ITEMS");
  const unchanged = await employee("GET", `/requests/${r.id}`);
  assert.equal(unchanged.data.version, 1);
  assert.equal(unchanged.data.history.length, 1);
});

test("invalid quantities, prices, dates and overflow are rejected without writes", async (t) => {
  const { client, db } = await fixture(t);
  const employee = await client("employee@test.local");
  const invalids = [
    draft({ purpose: " " }),
    draft({ request_date: "2026-02-30" }),
    draft({ items: null }),
    ...[0, -1, 1.5, "2", 1000001].map((quantity) =>
      draft({ items: [{ name: "Bad", quantity, unit_price_rupiah: 100 }] }),
    ),
    ...[-1, 0.1, "100"].map((unit_price_rupiah) =>
      draft({ items: [{ name: "Bad", quantity: 1, unit_price_rupiah }] }),
    ),
    draft({ items: [{ name: "", quantity: 1, unit_price_rupiah: 100 }] }),
    draft({
      items: [
        {
          name: "Too much",
          quantity: 1000000,
          unit_price_rupiah: 1000000000000,
        },
      ],
    }),
    draft({
      items: Array.from({ length: 101 }, () => ({
        name: "x",
        quantity: 1,
        unit_price_rupiah: 1,
      })),
    }),
  ];
  for (const input of invalids)
    assert.equal((await employee("POST", "/requests", input)).status, 422);
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM purchase_requests").get().n,
    0,
  );
});

test("zero-priced items can be created, submitted and approved, matching the reference", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const manager = await client("manager@test.local");
  const created = await employee(
    "POST",
    "/requests",
    draft({
      items: [{ name: "Perangkat hibah", quantity: 2, unit_price_rupiah: 0 }],
    }),
  );
  assert.equal(created.status, 201);
  assert.equal(created.data.total_rupiah, 0);
  assert.equal(created.data.items[0].line_total_rupiah, 0);
  const submitted = await employee(
    "POST",
    `/requests/${created.data.id}/submit`,
    { version: 1 },
  );
  assert.equal(submitted.status, 200);
  const approved = await manager(
    "POST",
    `/requests/${created.data.id}/approve`,
    { version: 2 },
  );
  assert.equal(approved.status, 200);
  assert.equal(approved.data.status, "APPROVED");
  assert.equal(approved.data.total_rupiah, 0);
});

test("employee cannot approve and a manager cannot approve their own request", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  let { data: r } = await employee("POST", "/requests", draft());
  r = (await employee("POST", `/requests/${r.id}/submit`, { version: 1 })).data;
  assert.equal(
    (
      await employee("POST", `/requests/${r.id}/approve`, {
        version: r.version,
      })
    ).status,
    403,
  );
  const manager = await client("manager@test.local");
  let { data: own } = await manager("POST", "/requests", draft());
  own = (await manager("POST", `/requests/${own.id}/submit`, { version: 1 }))
    .data;
  assert.equal(
    (
      await manager("POST", `/requests/${own.id}/approve`, {
        version: own.version,
      })
    ).status,
    403,
  );
  assert.equal(
    (await manager("POST", `/requests/${r.id}/approve`, { version: r.version }))
      .status,
    200,
  );
});

test("employees only see their own requests; managers cannot edit another owner draft", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const { data: r } = await employee("POST", "/requests", draft());
  const other = await client("other@test.local");
  assert.equal((await other("GET", `/requests/${r.id}`)).status, 404);
  assert.deepEqual((await other("GET", "/requests")).data, []);
  assert.equal(
    (await other("PUT", `/requests/${r.id}`, draft({ version: 1 }))).status,
    404,
  );
  const manager = await client("manager@test.local");
  assert.equal((await manager("GET", "/requests")).data.length, 1);
  assert.equal(
    (await manager("PUT", `/requests/${r.id}`, draft({ version: 1 }))).status,
    403,
  );
  assert.equal(
    (await manager("POST", `/requests/${r.id}/submit`, { version: 1 })).status,
    403,
  );
});

test("editing replaces items, recomputes total, increments version and records history", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const { data: r } = await employee("POST", "/requests", draft());
  const result = await employee(
    "PUT",
    `/requests/${r.id}`,
    draft({
      version: 1,
      items: [{ name: "Keyboard", quantity: 3, unit_price_rupiah: 500000 }],
    }),
  );
  assert.equal(result.status, 200);
  assert.equal(result.data.total_rupiah, 1500000);
  assert.equal(result.data.version, 2);
  assert.equal(result.data.items.length, 1);
  assert.deepEqual(
    result.data.history.map((h) => h.action),
    ["CREATED", "UPDATED"],
  );
  assert.equal(
    (await employee("PUT", `/requests/${r.id}`, draft({ version: 1 }))).status,
    409,
  );
  assert.equal(
    (await employee("POST", `/requests/${r.id}/submit`, {})).status,
    422,
  );
});

test("rejection requires a reason and rejected requests are final", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const manager = await client("manager@test.local");
  let { data: r } = await employee("POST", "/requests", draft());
  r = (await employee("POST", `/requests/${r.id}/submit`, { version: 1 })).data;
  assert.equal(
    (
      await manager("POST", `/requests/${r.id}/reject`, {
        version: r.version,
        comment: " ",
      })
    ).status,
    422,
  );
  const rejected = await manager("POST", `/requests/${r.id}/reject`, {
    version: r.version,
    comment: "Anggaran tidak tersedia",
  });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.data.history.at(-1).comment, "Anggaran tidak tersedia");
  assert.equal(
    (
      await manager("POST", `/requests/${r.id}/approve`, {
        version: rejected.data.version,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await employee("POST", `/requests/${r.id}/submit`, {
        version: rejected.data.version,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await employee(
        "PUT",
        `/requests/${r.id}`,
        draft({ version: rejected.data.version }),
      )
    ).status,
    409,
  );
});

test("submitted drafts cannot be edited and approved requests cannot be decided twice", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const manager = await client("manager@test.local");
  let { data: r } = await employee("POST", "/requests", draft());
  assert.equal(
    (await manager("POST", `/requests/${r.id}/approve`, { version: 1 })).status,
    409,
  );
  r = (await employee("POST", `/requests/${r.id}/submit`, { version: 1 })).data;
  assert.equal(
    (await employee("PUT", `/requests/${r.id}`, draft({ version: r.version })))
      .status,
    409,
  );
  const approved = await manager("POST", `/requests/${r.id}/approve`, {
    version: r.version,
  });
  assert.equal(approved.data.status, "APPROVED");
  assert.equal(
    (
      await manager("POST", `/requests/${r.id}/reject`, {
        version: approved.data.version,
        comment: "Again",
      })
    ).status,
    409,
  );
});

test("concurrent decisions have exactly one winner and one decision history", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const m1 = await client("manager@test.local"),
    m2 = await client("manager2@test.local");
  let { data: r } = await employee("POST", "/requests", draft());
  r = (await employee("POST", `/requests/${r.id}/submit`, { version: 1 })).data;
  const results = await Promise.all([
    m1("POST", `/requests/${r.id}/approve`, { version: r.version }),
    m2("POST", `/requests/${r.id}/reject`, {
      version: r.version,
      comment: "Concurrent rejection",
    }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const final = (await employee("GET", `/requests/${r.id}`)).data;
  assert.equal(final.version, 3);
  assert.equal(
    final.history.filter((h) => ["APPROVED", "REJECTED"].includes(h.action))
      .length,
    1,
  );
});

test("audit insertion failure rolls back status, version and history", async (t) => {
  const { client, db } = await fixture(t);
  const employee = await client("employee@test.local");
  const manager = await client("manager@test.local");
  let { data: r } = await employee("POST", "/requests", draft());
  r = (await employee("POST", `/requests/${r.id}/submit`, { version: 1 })).data;
  db.exec(`CREATE TRIGGER fail_history BEFORE INSERT ON approval_history
    WHEN NEW.action = 'APPROVED' BEGIN SELECT RAISE(ABORT, 'Simulated storage failure'); END;`);
  const failed = await manager("POST", `/requests/${r.id}/approve`, {
    version: r.version,
  });
  assert.equal(failed.status, 500);
  assert.equal(failed.error.code, "INTERNAL_ERROR");
  assert.ok(!failed.error.message.includes("Simulated"));
  const unchanged = (await employee("GET", `/requests/${r.id}`)).data;
  assert.equal(unchanged.status, "SUBMITTED");
  assert.equal(unchanged.version, 2);
  assert.equal(unchanged.history.length, 2);
  db.exec("DROP TRIGGER fail_history");
  assert.equal(
    (await manager("POST", `/requests/${r.id}/approve`, { version: 2 })).status,
    200,
  );
});

test("audit insertion failure also rolls back draft item replacement", async (t) => {
  const { client, db } = await fixture(t);
  const employee = await client("employee@test.local");
  const { data: r } = await employee("POST", "/requests", draft());
  db.exec(`CREATE TRIGGER fail_edit BEFORE INSERT ON approval_history
    WHEN NEW.action = 'UPDATED' BEGIN SELECT RAISE(ABORT, 'Failed'); END;`);
  const failed = await employee(
    "PUT",
    `/requests/${r.id}`,
    draft({ version: 1, items: [] }),
  );
  assert.equal(failed.status, 500);
  const unchanged = (await employee("GET", `/requests/${r.id}`)).data;
  assert.equal(unchanged.items[0].name, "Monitor");
  assert.equal(unchanged.total_rupiah, 5500000);
  assert.equal(unchanged.version, 1);
});

test("CSRF, cross-origin writes and expired sessions are rejected; logout revokes access", async (t) => {
  const { client, db } = await fixture(t);
  const employee = await client("employee@test.local");
  assert.equal(
    (await employee("POST", "/requests", draft(), { "X-CSRF-Token": "wrong" }))
      .status,
    403,
  );
  assert.equal(
    (
      await employee("POST", "/requests", draft(), {
        Origin: "https://evil.example",
      })
    ).status,
    403,
  );
  assert.equal((await employee("POST", "/auth/logout")).status, 204);
  assert.equal((await employee("GET", "/requests")).status, 401);
  const manager = await client("manager@test.local");
  db.prepare("UPDATE sessions SET expires_at = 0").run();
  assert.equal((await manager("GET", "/requests")).status, 401);
});

test("login attempts are rate limited and session cookie has browser protections", async (t) => {
  const { client } = await fixture(t);
  const employee = await client("employee@test.local");
  const logged = await employee("POST", "/auth/login", {
    email: "employee@test.local",
    password,
  });
  const cookie = logged.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const anon = await client();
  for (let i = 0; i < 10; i++)
    assert.equal(
      (
        await anon("POST", "/auth/login", {
          email: "x@x.local",
          password: "wrong",
        })
      ).status,
      401,
    );
  assert.equal(
    (
      await anon("POST", "/auth/login", {
        email: "x@x.local",
        password: "wrong",
      })
    ).status,
    429,
  );
});

test("history is immutable at the database boundary", async (t) => {
  const { client, db } = await fixture(t);
  const employee = await client("employee@test.local");
  await employee("POST", "/requests", draft());
  assert.throws(
    () => db.exec("UPDATE approval_history SET comment = 'tampered'"),
    /immutable/,
  );
  assert.throws(() => db.exec("DELETE FROM approval_history"), /immutable/);
});

test("migrations are repeatable and file database survives reopening", () => {
  const directory = mkdtempSync(join(tmpdir(), "procura-test-"));
  try {
    const path = join(directory, "test.sqlite");
    let db = openDatabase(path);
    db.prepare(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
    ).run("Persisted", "persist@test.local", hash, "EMPLOYEE");
    db.close();
    db = openDatabase(path);
    assert.equal(db.prepare("SELECT name FROM users").get().name, "Persisted");
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM schema_migrations").get().n,
      2,
    );
    db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("zero-price migration preserves existing items, indexes, relationships and history", () => {
  const directory = mkdtempSync(join(tmpdir(), "procura-upgrade-"));
  let db;
  try {
    const path = join(directory, "upgrade.sqlite");
    db = new DatabaseSync(path);
    db.exec(
      `PRAGMA foreign_keys = ON; CREATE TABLE schema_migrations (name TEXT PRIMARY KEY) STRICT;`,
    );
    db.exec(
      readFileSync(
        new URL("../migrations/001_initial.sql", import.meta.url),
        "utf8",
      ),
    );
    db.prepare("INSERT INTO schema_migrations (name) VALUES (?)").run(
      "001_initial.sql",
    );
    db.prepare(
      "INSERT INTO users (id, name, email, password_hash, role) VALUES (1, ?, ?, ?, ?)",
    ).run("Existing", "existing@test.local", hash, "EMPLOYEE");
    db.exec(`INSERT INTO purchase_requests (id, number, requester_id, request_date, purpose, total_rupiah, created_at, updated_at)
      VALUES (1, 'PR-EXISTING', 1, '2026-12-29', 'Existing data', 200, '2026-12-29T00:00:00Z', '2026-12-29T00:00:00Z');
      INSERT INTO request_items (id, request_id, name, quantity, unit_price_rupiah) VALUES (7, 1, 'Existing item', 2, 100);
      INSERT INTO approval_history (id, request_id, actor_id, action, occurred_at) VALUES (4, 1, 1, 'CREATED', '2026-12-29T00:00:00Z');`);
    db.close();
    db = openDatabase(path);
    const item = db.prepare("SELECT * FROM request_items WHERE id = 7").get();
    assert.equal(item.name, "Existing item");
    assert.equal(item.line_total_rupiah, 200);
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM approval_history").get().n,
      1,
    );
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    assert.ok(
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'idx_items_request'",
        )
        .get(),
    );
    db.exec(
      "INSERT INTO request_items (request_id, name, quantity, unit_price_rupiah) VALUES (1, 'Free item', 1, 0)",
    );
    assert.equal(
      db
        .prepare(
          "SELECT line_total_rupiah FROM request_items WHERE name = 'Free item'",
        )
        .get().line_total_rupiah,
      0,
    );
    assert.throws(() =>
      db.exec(
        "INSERT INTO request_items (request_id, name, quantity, unit_price_rupiah) VALUES (1, 'Invalid item', 1, -1)",
      ),
    );
  } finally {
    db?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

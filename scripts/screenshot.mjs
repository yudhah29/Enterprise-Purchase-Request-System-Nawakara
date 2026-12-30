import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, openSync, closeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { runtime, root } from "./runtime.mjs";
import { chromium, expect } from "@playwright/test";

// Launch the packaged Spring Boot app with isolated SQLite storage.
const directory = mkdtempSync(join(tmpdir(), "procura-browser-"));
const database = join(directory, "test.sqlite");
const { java, env } = runtime();
const port = Number(process.env.SMOKE_PORT || 3107);
const log = openSync(join(directory, "server.log"), "w");
const child = spawn(
  java,
  [
    "-jar",
    join(root, "backend", "target", "purchase-request.jar"),
    "--server.port=" + port,
    "--app.database-path=" + database,
  ],
  { cwd: root, env, stdio: ["ignore", log, log] },
);
let db, browser;
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null)
      throw new Error(
        "Spring Boot exited; check " + join(directory, "server.log"),
      );
    try {
      const response = await fetch("http://127.0.0.1:" + port + "/api/health");
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready)
    throw new Error(
      "Spring Boot startup timed out; check " + join(directory, "server.log"),
    );
  db = new DatabaseSync(database, { readOnly: true });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });
  const errors = [],
    mutations = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (["POST", "PUT"].includes(request.method()))
      mutations.push(new URL(request.url()).pathname);
  });
  const popup = page.locator("#confirmation");
  const confirm = (name) =>
    popup.getByRole("button", { name, exact: true }).click();
  const cancel = () => confirm("Batal");
  const countRequests = () =>
    db.prepare("SELECT count(*) AS n FROM purchase_requests").get().n;
  const lastRequest = () =>
    db
      .prepare("SELECT * FROM purchase_requests ORDER BY id DESC LIMIT 1")
      .get();
  const shot = (name) =>
    page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: true });
  mkdirSync("docs/screenshots", { recursive: true });
  await page.goto(`http://127.0.0.1:${port}`);
  await page.getByRole("heading", { name: "Masuk ke workspace" }).waitFor();
  assert.equal(
    await page
      .getByRole("textbox", { name: "Email kerja" })
      .evaluate((el) => el === document.activeElement),
    true,
    "Login focuses email",
  );
  await shot("01-login");
  await page.getByRole("button", { name: "Karyawan", exact: true }).click();
  await page.getByRole("button", { name: "Masuk ke workspace" }).click();
  await page.getByRole("heading", { name: "Pengajuan pembelian" }).waitFor();
  assert.equal(
    await page.locator("[data-row-action]").count(),
    0,
    "Employees have no decision buttons",
  );
  await shot("02-dashboard");

  await page
    .getByRole("button", { name: "Buat pengajuan", exact: true })
    .click();
  assert.equal(
    await page
      .getByLabel("Keperluan pembelian", { exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
    "Opening editor focuses purpose",
  );
  await page
    .getByLabel("Keperluan pembelian", { exact: true })
    .fill("Browser smoke test: perlengkapan tim");
  await page.getByLabel("Nama barang", { exact: true }).fill("Mouse wireless");
  await page.getByLabel("Jumlah barang", { exact: true }).fill("2");
  await page.getByLabel("Harga satuan rupiah", { exact: true }).fill("250000");

  // Dirty editor, Escape and item deletion all honor cancellation.
  await page.locator("#cancel-editor").click();
  await popup
    .getByRole("heading", { name: "Buang perubahan draft?" })
    .waitFor();
  await cancel();
  assert.equal(await page.locator("#editor").evaluate((el) => el.open), true);
  await page.keyboard.press("Escape");
  await popup
    .getByRole("heading", { name: "Buang perubahan draft?" })
    .waitFor();
  await cancel();
  await page.getByRole("button", { name: "Tambah barang" }).click();
  const newName = page.getByLabel("Nama barang", { exact: true }).last();
  const newQty = page.getByLabel("Jumlah barang", { exact: true }).last();
  const newPrice = page
    .getByLabel("Harga satuan rupiah", { exact: true })
    .last();
  assert.equal(
    await newName.evaluate((el) => el === document.activeElement),
    true,
    "Adding item immediately focuses its name",
  );
  await shot("09-input-focus");
  await page.keyboard.type("Barang uji fokus");
  await page.keyboard.press("Enter");
  assert.equal(
    await newQty.evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(await newQty.inputValue(), "1");
  await newQty.fill("0");
  assert.equal(await newQty.getAttribute("aria-invalid"), "true");
  await expect(
    page.locator("#item-rows tr:last-child .item-subtotal"),
  ).toHaveText("—");
  await page.keyboard.press("Enter");
  assert.equal(
    await newQty.evaluate((el) => el === document.activeElement),
    true,
    "Enter stays on invalid quantity",
  );
  await newQty.fill("1.5");
  assert.equal(await newQty.getAttribute("aria-invalid"), "true");
  await newQty.fill("2");
  assert.equal(await newQty.getAttribute("aria-invalid"), "false");
  await page.keyboard.press("Enter");
  assert.equal(
    await newPrice.evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(await newPrice.inputValue(), "0");
  await newPrice.fill("-1");
  assert.equal(await newPrice.getAttribute("aria-invalid"), "true");
  await newPrice.fill("");
  assert.equal(await newPrice.getAttribute("aria-invalid"), "true");
  await newPrice.fill("0");
  assert.equal(await newPrice.getAttribute("aria-invalid"), "false");
  assert.ok(
    (
      await page
        .locator("#item-rows tr:last-child .item-subtotal")
        .textContent()
    ).includes("0"),
  );
  await newPrice.fill("10");
  assert.equal(
    await newPrice.evaluate((el) => el === document.activeElement),
    true,
    "Live total updates preserve active input",
  );
  assert.ok(
    (await page.locator("#editor-total").textContent()).includes("500.020"),
  );
  await page.keyboard.press("Enter");
  assert.equal(
    await page
      .locator("#add-item")
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page
    .getByRole("button", { name: "Hapus barang", exact: true })
    .last()
    .click();
  await popup
    .getByRole("heading", { name: "Hapus barang dari draft?" })
    .waitFor();
  await cancel();
  assert.equal(await page.locator("#item-rows tr").count(), 2);
  assert.equal(
    await page
      .getByRole("button", { name: "Hapus barang", exact: true })
      .last()
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page
    .getByRole("button", { name: "Hapus barang", exact: true })
    .last()
    .click();
  await confirm("Ya, hapus barang");
  await expect(page.locator("#item-rows tr")).toHaveCount(1);
  await expect(
    page.getByLabel("Nama barang", { exact: true }),
    "Deleting item restores focus after the modal closes",
  ).toBeFocused();
  const beforeInvalid = mutations.length;
  await page.getByLabel("Keperluan pembelian", { exact: true }).fill("   ");
  await page.getByRole("button", { name: "Simpan draft", exact: true }).click();
  assert.equal(
    await page
      .getByLabel("Keperluan pembelian", { exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(await popup.evaluate((el) => el.open), false);
  assert.equal(mutations.length, beforeInvalid);
  await page
    .getByLabel("Keperluan pembelian", { exact: true })
    .fill("Browser smoke test: perlengkapan tim");
  await page.getByLabel("Jumlah barang", { exact: true }).fill("0");
  await page.getByRole("button", { name: "Simpan draft", exact: true }).click();
  assert.equal(
    await page
      .getByLabel("Jumlah barang", { exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(mutations.length, beforeInvalid);
  await page.getByLabel("Jumlah barang", { exact: true }).fill("2");
  await shot("03-create-request");

  const originalCount = countRequests(),
    beforeSave = mutations.length;
  await page.getByRole("button", { name: "Simpan draft", exact: true }).click();
  await popup.getByRole("heading", { name: "Simpan draft baru?" }).waitFor();
  assert.equal(countRequests(), originalCount);
  assert.equal(
    mutations.length,
    beforeSave,
    "Opening confirmation sends no mutation",
  );
  await cancel();
  assert.equal(countRequests(), originalCount);
  await expect(
    page.getByRole("button", { name: "Simpan draft", exact: true }),
    "Cancel save restores focus after the modal closes",
  ).toBeFocused();
  await page.getByRole("button", { name: "Simpan draft", exact: true }).click();
  await confirm("Ya, simpan draft");
  await expect(page.locator("#editor")).not.toBeVisible();
  await page
    .getByRole("heading", { name: "Informasi pengajuan", exact: true })
    .waitFor();
  assert.equal(countRequests(), originalCount + 1);
  assert.equal(
    await page.getByText("Mouse wireless", { exact: true }).count(),
    1,
  );
  await page.getByRole("button", { name: "Edit draft", exact: true }).click();
  await page.getByLabel("Jumlah barang", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Simpan draft", exact: true }).click();
  await confirm("Ya, simpan draft");
  await expect(page.locator("#editor")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Ajukan untuk persetujuan", exact: true })
    .waitFor();
  assert.equal(lastRequest().total_rupiah, 750000);

  await page
    .getByRole("button", { name: "Ajukan untuk persetujuan", exact: true })
    .click();
  await popup
    .getByRole("heading", { name: "Ajukan untuk persetujuan?" })
    .waitFor();
  await cancel();
  assert.equal(lastRequest().status, "DRAFT");
  await page
    .getByRole("button", { name: "Ajukan untuk persetujuan", exact: true })
    .click();
  await confirm("Ya, ajukan");
  await page
    .getByRole("heading", { name: "Diajukan untuk persetujuan", exact: true })
    .waitFor();

  const beforeLogout = mutations.length;
  await page.getByRole("button", { name: "Keluar dari workspace" }).click();
  await popup
    .getByRole("heading", { name: "Keluar dari workspace?" })
    .waitFor();
  await cancel();
  assert.equal(
    mutations.length,
    beforeLogout,
    "Canceled logout sends no request",
  );
  await page.getByRole("button", { name: "Keluar dari workspace" }).click();
  await confirm("Ya, keluar");
  await page.getByRole("button", { name: "Manajer", exact: true }).click();
  await page.getByRole("button", { name: "Masuk ke workspace" }).click();
  await page
    .getByRole("heading", { name: "Pengajuan pembelian", exact: true })
    .waitFor();
  assert.equal(
    await page.getByRole("columnheader", { name: "Aksi", exact: true }).count(),
    1,
  );
  assert.equal(await page.locator('[data-row-action="approve"]').count(), 3);
  assert.equal(await page.locator('[data-row-action="reject"]').count(), 3);
  await shot("07-table-actions");
  await page.getByRole("button", { name: /Perlu persetujuan/ }).click();

  const row = page.getByRole("row").filter({ hasText: "Browser smoke test" });
  const requestId = lastRequest().id;
  const beforeApprove = mutations.length;
  await row.locator('[data-row-action="approve"]').click();
  await popup
    .getByRole("heading", { name: "Setujui pengajuan ini?" })
    .waitFor();
  assert.ok((await popup.textContent()).includes(lastRequest().number));
  await cancel();
  assert.equal(lastRequest().status, "SUBMITTED");
  assert.equal(mutations.length, beforeApprove);
  await row.locator('[data-row-action="approve"]').click();
  await page.keyboard.press("Escape");
  assert.equal(lastRequest().status, "SUBMITTED");
  await row.locator('[data-row-action="approve"]').click();
  await popup
    .getByLabel("Komentar (opsional)")
    .fill("Disetujui sesuai kebutuhan tim.");
  await shot("04-approval");

  // A server failure keeps the modal open with the comment intact, enabling a deliberate retry.
  await page.route(`**/api/requests/${requestId}/approve`, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        error: {
          code: "INTERNAL_ERROR",
          message: "Koneksi penyimpanan gagal. Silakan coba lagi.",
        },
      }),
    }),
  );
  await confirm("Ya, setujui");
  await popup
    .getByRole("alert")
    .filter({ hasText: "Koneksi penyimpanan gagal" })
    .waitFor();
  assert.equal(lastRequest().status, "SUBMITTED");
  assert.equal(
    await popup.getByLabel("Komentar (opsional)").inputValue(),
    "Disetujui sesuai kebutuhan tim.",
  );
  await page.unroute(`**/api/requests/${requestId}/approve`);

  // Hold the response explicitly: CI speed must not decide whether the busy state is observed.
  let releaseApproval;
  const approvalGate = new Promise((resolve) => {
    releaseApproval = resolve;
  });
  await page.route(`**/api/requests/${requestId}/approve`, async (route) => {
    await approvalGate;
    await route.continue();
  });
  const beforeConfirm = mutations.length;
  try {
    await confirm("Ya, setujui");
    await page.keyboard.press("Escape");
    assert.equal(await popup.evaluate((el) => el.open), true);
    await expect(
      popup.getByRole("button", { name: "Batal", exact: true }),
    ).toBeDisabled();
  } finally {
    releaseApproval();
  }
  await page
    .getByText("Keputusan berhasil disimpan.", { exact: true })
    .waitFor();
  await page.unroute(`**/api/requests/${requestId}/approve`);
  assert.equal(mutations.length, beforeConfirm + 1);
  assert.equal(lastRequest().status, "APPROVED");
  assert.equal(
    await page
      .getByRole("row")
      .filter({ hasText: "Browser smoke test" })
      .count(),
    0,
    "Decided request leaves approval queue",
  );
  await page
    .getByRole("button", { name: "Semua pengajuan", exact: true })
    .click();
  await row.getByRole("button", { name: /Lihat detail/ }).click();
  await page
    .getByRole("heading", { name: "Pengajuan disetujui", exact: true })
    .waitFor();
  await shot("05-audit-trail");
  await page.reload();
  await page
    .getByRole("heading", { name: "Pengajuan pembelian", exact: true })
    .waitFor();
  assert.equal(await row.getByText("Disetujui", { exact: true }).count(), 1);
  assert.equal(await row.locator("[data-row-action]").count(), 0);

  // Reject directly from the table: blank and whitespace reasons never hit the API.
  const sariRow = page
    .getByRole("row")
    .filter({ hasText: "Materi cetak untuk kegiatan operasional" });
  await sariRow.locator('[data-row-action="reject"]').click();
  assert.equal(
    await popup
      .getByLabel("Alasan penolakan")
      .evaluate((el) => el === document.activeElement),
    true,
    "Reject modal focuses mandatory reason",
  );
  const beforeReject = mutations.length;
  await confirm("Ya, tolak");
  assert.equal(mutations.length, beforeReject);
  await popup.getByLabel("Alasan penolakan").fill("   ");
  await confirm("Ya, tolak");
  assert.equal(mutations.length, beforeReject);
  await popup
    .getByLabel("Alasan penolakan")
    .fill("Anggaran cetak belum tersedia.");
  await shot("08-reject-confirmation");
  await confirm("Ya, tolak");
  await sariRow.getByText("Ditolak", { exact: true }).waitFor();
  assert.equal(await sariRow.locator("[data-row-action]").count(), 0);

  // Detail buttons use the same confirmation modal.
  const pendingRow = page
    .getByRole("row")
    .filter({ hasText: "Perlengkapan kerja tim Engineering" });
  await pendingRow.getByRole("button", { name: /Lihat detail/ }).click();
  await page
    .getByRole("button", { name: "Setujui pengajuan", exact: true })
    .click();
  await popup
    .getByRole("heading", { name: "Setujui pengajuan ini?" })
    .waitFor();
  await cancel();
  await page
    .getByRole("button", { name: "Tolak pengajuan", exact: true })
    .click();
  await popup.getByLabel("Alasan penolakan").fill("Kebutuhan sudah dipenuhi.");
  await confirm("Ya, tolak");
  await page
    .getByRole("heading", { name: "Pengajuan ditolak", exact: true })
    .waitFor();
  await page.getByText("Kebutuhan sudah dipenuhi.", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Kembali ke daftar", exact: true })
    .click();

  // Search/filter, discard confirmation and responsive checks.
  await page
    .getByRole("searchbox", { name: "Cari pengajuan" })
    .fill("does-not-exist");
  await page
    .getByText("Belum ada pengajuan di sini", { exact: true })
    .waitFor();
  await page.getByRole("searchbox", { name: "Cari pengajuan" }).fill("");
  await page.getByRole("button", { name: "Ditolak", exact: true }).click();
  assert.equal(await page.locator("tbody tr").count(), 3);
  await page.getByRole("button", { name: "Semua", exact: true }).click();
  await page
    .getByRole("button", { name: "Buat pengajuan", exact: true })
    .click();
  await page
    .getByLabel("Keperluan pembelian", { exact: true })
    .fill("Unsaved draft");
  await page.getByRole("button", { name: "Hapus barang", exact: true }).click();
  await confirm("Ya, hapus barang");
  await expect(page.locator("#empty-items-note")).toBeVisible();
  await expect(
    page.locator("#add-item"),
    "Last deletion focuses add item after the modal closes",
  ).toBeFocused();
  await page
    .getByRole("button", { name: "Tambah barang", exact: true })
    .click();
  assert.equal(
    await page
      .getByLabel("Nama barang", { exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page.locator("#close-editor").click();
  await confirm("Ya, buang perubahan");
  await expect(page.locator("#editor")).not.toBeVisible();
  assert.equal(countRequests(), originalCount + 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("06-mobile");
  await page.getByRole("button", { name: "Keluar dari workspace" }).click();
  await popup
    .getByRole("heading", { name: "Keluar dari workspace?" })
    .waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "No horizontal overflow on mobile",
  );
  await cancel();
  assert.deepEqual(errors, []);
  console.log(
    "Browser checks passed: input focus/Enter/live validation, table actions, confirmation/cancel, required rejection reason, busy/error handling, draft/discard/logout, search/filter and mobile. Nine screenshots saved.",
  );
} catch (error) {
  if (process.env.GITHUB_ACTIONS) {
    const detail = String(error.stack ?? error)
      .replaceAll("%", "%25")
      .replaceAll("\r", "%0D")
      .replaceAll("\n", "%0A");
    console.error(`::error title=Browser smoke check::${detail}`);
  }
  const failedPage = browser?.contexts()[0]?.pages()[0];
  if (failedPage) {
    console.error("Page:", await failedPage.locator("body").innerText());
    await failedPage.screenshot({
      path: "data/browser-failure.png",
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  db?.close();
  child.kill();
  closeSync(log);
}

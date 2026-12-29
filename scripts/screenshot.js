import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { openDatabase } from "../src/database.js";
import { createApp } from "../src/app.js";
import { seedDemo } from "./seed.js";

// Isolated demo database: screenshot generation never mutates the user's data.
const db = openDatabase();
seedDemo(db);
const server = createApp(db).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  mkdirSync("docs/screenshots", { recursive: true });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole("heading", { name: "Masuk ke workspace" }).waitFor();
  await page.screenshot({
    path: "docs/screenshots/01-login.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Karyawan", exact: true }).click();
  await page.getByRole("button", { name: "Masuk ke workspace" }).click();
  await page.getByRole("heading", { name: "Pengajuan pembelian" }).waitFor();
  await page.screenshot({
    path: "docs/screenshots/02-dashboard.png",
    fullPage: true,
  });

  // Exercise a full browser journey, including draft editing and persisted reload.
  await page
    .getByRole("button", { name: "Buat pengajuan", exact: true })
    .click();
  await page
    .getByLabel("Keperluan pembelian", { exact: true })
    .fill("Browser smoke test: perlengkapan tim");
  await page.getByLabel("Nama barang", { exact: true }).fill("Mouse wireless");
  await page.getByLabel("Jumlah barang", { exact: true }).fill("2");
  await page.getByLabel("Harga satuan rupiah", { exact: true }).fill("250000");
  await page.screenshot({
    path: "docs/screenshots/03-create-request.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Simpan draft" }).click();
  await page
    .getByRole("heading", { name: "Informasi pengajuan", exact: true })
    .waitFor();
  assert.equal(
    await page.getByText("Mouse wireless", { exact: true }).count(),
    1,
  );
  await page.getByRole("button", { name: "Edit draft" }).click();
  await page.getByLabel("Jumlah barang", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Simpan draft" }).click();
  await page
    .getByRole("button", { name: "Ajukan untuk persetujuan" })
    .waitFor();
  await page.getByRole("button", { name: "Ajukan untuk persetujuan" }).click();
  await page
    .getByRole("heading", { name: "Diajukan untuk persetujuan", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Keluar dari workspace" }).click();
  await page.getByRole("button", { name: "Manajer", exact: true }).click();
  await page.getByRole("button", { name: "Masuk ke workspace" }).click();
  await page
    .getByRole("heading", { name: "Pengajuan pembelian", exact: true })
    .waitFor();
  await page.getByRole("button", { name: /Perlu persetujuan/ }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "Browser smoke test" })
    .getByRole("button", { name: /Lihat detail/ })
    .click();
  await page
    .getByLabel("Komentar / alasan penolakan")
    .fill("Disetujui sesuai kebutuhan tim.");
  await page.screenshot({
    path: "docs/screenshots/04-approval.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Setujui pengajuan", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Pengajuan disetujui", exact: true })
    .waitFor();
  await page.screenshot({
    path: "docs/screenshots/05-audit-trail.png",
    fullPage: true,
  });
  await page.reload();
  await page
    .getByRole("heading", { name: "Pengajuan pembelian", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("row")
      .filter({ hasText: "Browser smoke test" })
      .getByText("Disetujui", { exact: true })
      .count(),
    1,
  );

  // Search/filter and responsive checks.
  await page
    .getByRole("searchbox", { name: "Cari pengajuan" })
    .fill("does-not-exist");
  await page
    .getByText("Belum ada pengajuan di sini", { exact: true })
    .waitFor();
  await page.getByRole("searchbox", { name: "Cari pengajuan" }).fill("");
  await page.getByRole("button", { name: "Ditolak", exact: true }).click();
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.getByRole("button", { name: "Semua", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "docs/screenshots/06-mobile.png",
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "No page-level horizontal overflow on mobile",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Browser smoke checks passed. Six screenshots saved in docs/screenshots/.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  db.close();
}

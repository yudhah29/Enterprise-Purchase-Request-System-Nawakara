const icons = {
  logo: '<path d="M6 20V4h8a5 5 0 0 1 0 10H6m5-5h4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  file: '<path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8m-8 4h6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield:
    '<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6z"/><path d="m8 12 3 3 5-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M4 12h15m-5-5 5 5-5 5"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  back: '<path d="M20 12H5m5-5-5 5 5 5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  logout: '<path d="M10 4H4v16h6m4-13 5 5-5 5m-6-5h11"/>',
  building:
    '<path d="M4 21V5h10v16m0-12h6v12M2 21h20M8 9h2m-2 4h2m-2 4h2m7-4h1m-1 4h1"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  edit: '<path d="m14 5 5 5M4 20l5-1L21 7l-5-5L4 14z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  refresh:
    '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.file}</svg>`;
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
const date = (value) =>
  new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
const timestamp = (value) =>
  `${new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value))} WIB`;
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const initials = (name) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("");
const statusLabels = {
  DRAFT: "Draft",
  SUBMITTED: "Menunggu",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
};
const actionLabels = {
  CREATED: "Draft dibuat",
  UPDATED: "Draft diperbarui",
  SUBMITTED: "Diajukan untuk persetujuan",
  APPROVED: "Pengajuan disetujui",
  REJECTED: "Pengajuan ditolak",
};
const badge = (status) =>
  `<span class="badge ${status}">${statusLabels[status]}</span>`;
const app = document.querySelector("#app");
const dialog = document.querySelector("#editor");
const confirmation = document.querySelector("#confirmation");
let editorSnapshot = "";
let itemSequence = 0;
const MAX_MONEY = 1_000_000_000_000;
let user,
  requests = [],
  current = null,
  filter = "ALL",
  search = "",
  queue = false,
  editing = null;
let toastTimer;

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(user ? { "X-CSRF-Token": user.csrf_token } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && user) {
      user = null;
      dialog.close();
      confirmation.close();
      renderLogin();
    }
    const error = new Error(
      result.error?.message || "Tidak dapat menghubungi server.",
    );
    error.code = result.error?.code;
    throw error;
  }
  return result.data;
}
function toast(message, error = false) {
  const el = document.querySelector("#toast");
  clearTimeout(toastTimer);
  el.textContent = message;
  el.className = error ? "error" : "";
  el.hidden = false;
  toastTimer = setTimeout(
    () => {
      el.hidden = true;
    },
    error ? 7000 : 4000,
  );
}
const brand = () =>
  `<div class="brand"><span class="brand-icon">${icon("logo")}</span>procura<span class="muted">.</span></div>`;

function focusField(element) {
  if (!element?.isConnected || !element.getClientRects().length) return;
  element.focus();
  element.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// All sensitive actions share one modal. Nothing is changed before explicit confirmation.
function confirmAction({
  title,
  description,
  confirmLabel,
  danger = false,
  request = null,
  comment = null,
  onConfirm,
  returnFocus = null,
}) {
  if (confirmation.open) return Promise.resolve(null);
  const trigger = document.activeElement;
  confirmation.innerHTML = `<form id="confirmation-form">
    <div class="confirmation-body"><span class="confirmation-icon ${danger ? "danger" : ""}">${icon(danger ? "close" : "shield")}</span>
      <h2 id="confirmation-title">${esc(title)}</h2><p id="confirmation-description">${esc(description)}</p>
      ${request ? `<dl class="confirmation-summary"><div><dt>Nomor pengajuan</dt><dd>${esc(request.number)}</dd></div><div><dt>Pemohon</dt><dd>${esc(request.requester_name)}</dd></div><div><dt>Keperluan</dt><dd>${esc(request.purpose)}</dd></div><div><dt>Total</dt><dd>${money(request.total_rupiah)}</dd></div></dl>` : ""}
      ${comment ? `<label class="field">${comment.required ? "Alasan penolakan" : "Komentar (opsional)"}<textarea id="confirmation-comment" maxlength="1000" ${comment.required ? "required" : ""} placeholder="${comment.required ? "Jelaskan alasan penolakan…" : "Tambahkan catatan…"}">${esc(comment.value ?? "")}</textarea></label>` : ""}
      <div id="confirmation-error" class="form-error" role="alert" hidden></div>
    </div><div class="confirmation-footer"><button type="button" class="btn" id="confirmation-cancel" autofocus>Batal</button><button type="submit" class="btn ${danger ? "danger-solid" : "primary"}" id="confirmation-submit">${esc(confirmLabel)}</button></div>
  </form>`;
  return new Promise((resolve, reject) => {
    let busy = false;
    let outcome = null;
    let failure = null;
    // Settle only after the close event so it cannot cancel a subsequently opened modal.
    confirmation.addEventListener(
      "close",
      () => {
        focusField(returnFocus ? returnFocus(outcome !== null) : trigger);
        if (failure) reject(failure);
        else resolve(outcome);
      },
      { once: true },
    );
    confirmation.oncancel = (event) => {
      if (busy) event.preventDefault();
    };
    document.querySelector("#confirmation-cancel").onclick = () =>
      confirmation.close();
    const commentInput = document.querySelector("#confirmation-comment");
    commentInput?.addEventListener("input", () => {
      commentInput.setCustomValidity("");
      commentInput.setAttribute("aria-invalid", "false");
    });
    commentInput?.addEventListener("invalid", () =>
      commentInput.setAttribute("aria-invalid", "true"),
    );
    document.querySelector("#confirmation-form").onsubmit = async (event) => {
      event.preventDefault();
      if (busy) return;
      const value = commentInput?.value.trim() ?? "";
      if (comment?.required && !value) {
        commentInput.setCustomValidity("Alasan penolakan wajib diisi.");
        commentInput.setAttribute("aria-invalid", "true");
        focusField(commentInput);
        commentInput.reportValidity();
        return;
      }
      busy = true;
      const buttons = confirmation.querySelectorAll("button");
      buttons.forEach((button) => {
        button.disabled = true;
      });
      if (commentInput) commentInput.disabled = true;
      const submit = document.querySelector("#confirmation-submit");
      submit.textContent = "Memproses…";
      const errorBox = document.querySelector("#confirmation-error");
      errorBox.hidden = true;
      try {
        const result = await onConfirm(value);
        outcome = { value: result };
        confirmation.close();
      } catch (error) {
        if (
          ["VERSION_CONFLICT", "INVALID_STATUS", "UNAUTHENTICATED"].includes(
            error.code,
          ) ||
          !confirmation.open
        ) {
          failure = error;
          confirmation.close();
        } else {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
        }
      } finally {
        busy = false;
        buttons.forEach((button) => {
          button.disabled = false;
        });
        if (commentInput) commentInput.disabled = false;
        submit.textContent = confirmLabel;
      }
    };
    confirmation.showModal();
    if (comment?.required) focusField(commentInput);
  });
}

function renderLogin() {
  clearTimeout(toastTimer);
  document.querySelector("#toast").hidden = true;
  app.innerHTML = `<main class="login">
    <section class="login-story">${brand()}<div><div class="eyebrow">A little structure. A lot of clarity.</div>
      <h1>Pengadaan yang rapi.<br><em>Keputusan yang pasti.</em></h1>
      <p>Dari kebutuhan pertama hingga persetujuan akhir. Satu tempat untuk setiap pengajuan pembelian tim Anda.</p>
      <div class="story-flow"><span>01 &nbsp; Buat pengajuan</span>${icon("arrow")}<span>02 &nbsp; Tinjau</span>${icon("arrow")}<span>03 &nbsp; Setujui</span></div></div>
      <div class="story-foot">PROCURA WORKSPACE &nbsp; / &nbsp; ENTERPRISE PURCHASE REQUEST</div>
    </section>
    <section class="login-main"><div class="login-box"><div class="eyebrow muted">Selamat datang kembali</div>
      <h2>Masuk ke workspace</h2><p>Kelola kebutuhan tim dan pantau setiap persetujuan dengan lebih mudah.</p>
      <form id="login-form"><div id="login-error" class="form-error" role="alert" hidden></div>
        <label class="field">Email kerja<input type="email" name="email" placeholder="nama@perusahaan.com" autocomplete="username" required maxlength="254"></label>
        <label class="field">Password<input type="password" name="password" placeholder="Masukkan password" autocomplete="current-password" required maxlength="200"></label>
        <button class="btn primary full" type="submit">Masuk ke workspace ${icon("arrow")}</button>
      </form>
      <div class="demo-box"><div class="eyebrow muted">Coba workspace demo</div><p>Pilih peran untuk mengisi akun contoh, lalu klik Masuk. Akun ini tersedia setelah menjalankan seed.</p>
        <div class="demo-buttons"><button class="btn sm" data-demo="employee">${icon("file")} Karyawan</button><button class="btn sm" data-demo="manager">${icon("shield")} Manajer</button></div>
      </div>
    </div></section></main>`;
  document.querySelector("#login-form").addEventListener("submit", login);
  document.querySelectorAll("[data-demo]").forEach((button) =>
    button.addEventListener("click", () => {
      const form = document.querySelector("#login-form");
      form.email.value =
        button.dataset.demo === "manager"
          ? "ratna@example.com"
          : "yudha@example.com";
      form.password.value =
        button.dataset.demo === "manager" ? "Manager123!" : "Employee123!";
      form.querySelector("[type=submit]").focus();
    }),
  );
  focusField(document.querySelector("#login-form").elements.email);
}

async function login(event) {
  event.preventDefault();
  const form = event.currentTarget,
    button = form.querySelector("[type=submit]");
  button.disabled = true;
  document.querySelector("#login-error").hidden = true;
  try {
    user = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: form.email.value,
        password: form.password.value,
      }),
    });
    queue = false;
    filter = "ALL";
    search = "";
    current = null;
    await loadList();
  } catch (error) {
    const el = document.querySelector("#login-error");
    if (el) {
      el.textContent = error.message;
      el.hidden = false;
    } else toast(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function shell(content) {
  const count = requests.filter(
    (r) => r.status === "SUBMITTED" && r.requester_id !== user.id,
  ).length;
  app.innerHTML = `<div class="shell"><aside class="sidebar">${brand()}
    <div class="workspace-name"><div class="workspace-icon">${icon("building")}</div><div><strong>Nawakara</strong><small>Purchase workspace</small></div></div>
    <nav aria-label="Navigasi utama"><div class="nav-label">WORKSPACE</div>
      <button class="nav-btn ${!queue ? "active" : ""}" data-nav="all">${icon("grid")} Semua pengajuan</button>
      ${user.role === "MANAGER" ? `<button class="nav-btn ${queue ? "active" : ""}" data-nav="queue">${icon("clock")} Perlu persetujuan <span class="nav-count">${count}</span></button>` : ""}
    </nav><div class="sidebar-tip">${icon("shield")}<strong>Setiap langkah, tercatat.</strong><p>Riwayat aktivitas membantu tim membuat keputusan dengan transparan.</p></div>
    <div class="user-box"><span class="avatar">${esc(initials(user.name))}</span><div class="user-info"><strong>${esc(user.name)}</strong><small>${user.role === "MANAGER" ? "Manajer" : "Karyawan"}</small></div>
      <button class="btn quiet" id="logout" aria-label="Keluar dari workspace" title="Keluar">${icon("logout")}</button></div>
    </aside><div class="main"><header class="topbar"><div class="breadcrumb">Workspace ${icon("chevron")} <span>Purchase requests</span></div>
      <div class="topbar-right"><span class="date-label">${date(new Date())}</span><span class="live-label"><i class="live-dot"></i>Workspace aktif</span><span class="avatar" title="${esc(user.name)}">${esc(initials(user.name))}</span></div></header>
      <main class="content" id="content">${content}</main></div></div>`;
  document.querySelector("#logout").addEventListener("click", async () => {
    try {
      const confirmed = await confirmAction({
        title: "Keluar dari workspace?",
        description:
          "Anda perlu masuk kembali untuk melanjutkan pengelolaan pengajuan.",
        confirmLabel: "Ya, keluar",
        onConfirm: () => api("/auth/logout", { method: "POST" }),
      });
      if (!confirmed) return;
      user = null;
      requests = [];
      current = null;
      renderLogin();
    } catch (error) {
      toast(error.message, true);
    }
  });
  document.querySelectorAll("[data-nav]").forEach((button) =>
    button.addEventListener("click", () => {
      queue = button.dataset.nav === "queue";
      current = null;
      filter = "ALL";
      search = "";
      renderList();
    }),
  );
}

async function loadList() {
  requests = await api("/requests");
  renderList();
}
function renderList() {
  current = null;
  const count = (status) => requests.filter((r) => r.status === status).length;
  shell(`<div class="page-head"><div><div class="eyebrow">Procurement overview</div><h1>${queue ? "Perlu persetujuan" : "Pengajuan pembelian"}</h1>
    <p>${queue ? "Tinjau kebutuhan tim dan berikan keputusan Anda." : "Semua kebutuhan tim, tertata dalam satu workspace."}</p></div>
    <button class="btn primary" id="new-request">${icon("plus")} Buat pengajuan</button></div>
    <section class="stats" aria-label="Ringkasan pengajuan">
      ${stat("Total pengajuan", requests.length, "Seluruh pengajuan yang dapat Anda akses", "file", true)}
      ${stat("Menunggu persetujuan", count("SUBMITTED"), "Siap ditinjau oleh manajer", "clock")}
      ${stat("Disetujui", count("APPROVED"), "Pengajuan yang telah disetujui", "check")}
      ${stat("Draft", count("DRAFT"), "Belum diajukan untuk persetujuan", "edit")}
    </section>
    <section class="panel"><div class="panel-head"><div><h2>${queue ? "Antrean persetujuan" : "Daftar pengajuan"}</h2><p>${user.role === "MANAGER" ? "Pantau dan tinjau pengajuan seluruh tim." : "Pantau status dan detail pengajuan Anda."}</p></div><button class="btn sm" id="refresh">${icon("refresh")} Muat ulang</button></div>
      <div class="tools"><div class="tabs" role="group" aria-label="Filter status">${[["ALL", "Semua"], ...Object.entries(statusLabels)].map(([key, label]) => `<button class="tab ${filter === key ? "active" : ""}" data-filter="${key}" aria-pressed="${filter === key}">${label}</button>`).join("")}</div>
      <label class="search">${icon("search")}<input id="search" type="search" placeholder="Cari nomor, keperluan, pemohon…" aria-label="Cari pengajuan" value="${esc(search)}"></label></div>
      <div id="request-table"></div>
    </section><footer class="footnote"><span>${icon("shield")} Total diverifikasi di server · Waktu dalam WIB</span><span>PROCURA &nbsp;/&nbsp; PURCHASE WORKSPACE</span></footer>`);
  document
    .querySelector("#new-request")
    .addEventListener("click", () => openEditor());
  document.querySelector("#refresh").addEventListener("click", async () => {
    try {
      await loadList();
      toast("Daftar pengajuan diperbarui.");
    } catch (e) {
      toast(e.message, true);
    }
  });
  document.querySelectorAll("[data-filter]").forEach((button) =>
    button.addEventListener("click", () => {
      filter = button.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((b) => {
        b.classList.toggle("active", b.dataset.filter === filter);
        b.setAttribute("aria-pressed", b.dataset.filter === filter);
      });
      renderTable();
    }),
  );
  document.querySelector("#search").addEventListener("input", (e) => {
    search = e.target.value;
    renderTable();
  });
  renderTable();
}
function stat(label, value, foot, type, featured = false) {
  return `<article class="stat ${featured ? "featured" : ""}"><div class="stat-top">${label}<span class="stat-icon">${icon(type)}</span></div><div class="stat-value">${String(value).padStart(2, "0")}</div><div class="stat-foot">${foot}</div></article>`;
}
function renderTable() {
  const term = search.trim().toLowerCase();
  const rows = requests.filter(
    (r) =>
      (!queue || (r.status === "SUBMITTED" && r.requester_id !== user.id)) &&
      (filter === "ALL" || r.status === filter) &&
      `${r.number} ${r.purpose} ${r.requester_name}`
        .toLowerCase()
        .includes(term),
  );
  document.querySelector("#request-table").innerHTML = rows.length
    ? `<div class="table-scroll"><table><thead><tr><th>Nomor & keperluan</th><th>Pemohon</th><th>Tanggal</th><th class="num">Total pengajuan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
    ${rows
      .map(
        (
          r,
        ) => `<tr><td><div class="request-number">${esc(r.number)}</div><div class="purpose-cell" title="${esc(r.purpose)}">${esc(r.purpose)}</div></td>
      <td data-label="Pemohon"><div class="requester"><span class="avatar">${esc(initials(r.requester_name))}</span><div>${esc(r.requester_name)}<small>${r.item_count} barang</small></div></div></td>
      <td class="muted" data-label="Tanggal">${date(r.request_date)}</td><td class="num amount" data-label="Total pengajuan">${money(r.total_rupiah)}</td><td data-label="Status">${badge(r.status)}</td>
      <td data-label="Aksi"><div class="row-actions"><button class="btn sm" data-detail="${r.id}" aria-label="Lihat detail ${esc(r.number)}">${icon("eye")} Detail</button>${user.role === "MANAGER" && r.status === "SUBMITTED" && r.requester_id !== user.id ? `<button class="btn sm primary" data-row-action="approve" data-id="${r.id}" aria-label="Setujui ${esc(r.number)}">${icon("check")} Setujui</button><button class="btn sm danger" data-row-action="reject" data-id="${r.id}" aria-label="Tolak ${esc(r.number)}">${icon("close")} Tolak</button>` : ""}</div></td></tr>`,
      )
      .join("")}
    </tbody></table></div><div class="table-footer"><span>Menampilkan ${rows.length} dari ${requests.length} pengajuan</span><span>Terbaru terlebih dahulu · Maks. 200 pengajuan</span></div>`
    : `<div class="empty">${icon("file")}<strong>Belum ada pengajuan di sini</strong><p>${term || filter !== "ALL" ? "Coba kata pencarian atau filter status yang lain." : queue ? "Tidak ada pengajuan yang perlu Anda tinjau." : "Buat pengajuan pertama untuk kebutuhan tim Anda."}</p></div>`;
  document
    .querySelectorAll("[data-detail]")
    .forEach((button) =>
      button.addEventListener("click", () =>
        loadDetail(Number(button.dataset.detail)),
      ),
    );
  document.querySelectorAll("[data-row-action]").forEach((button) =>
    button.addEventListener("click", () => {
      const request = requests.find((r) => r.id === Number(button.dataset.id));
      if (request) decide(button.dataset.rowAction, request, true);
    }),
  );
}
async function loadDetail(id) {
  try {
    current = await api(`/requests/${id}`);
    renderDetail();
  } catch (error) {
    toast(error.message, true);
  }
}
function renderDetail() {
  const r = current;
  const own = r.requester_id === user.id;
  const canEdit = own && r.status === "DRAFT";
  const canDecide = !own && user.role === "MANAGER" && r.status === "SUBMITTED";
  shell(`<button class="btn quiet back-btn" id="back">${icon("back")} Kembali ke daftar</button>
    <div class="page-head"><div><div class="eyebrow">Detail pengajuan</div><h1>${esc(r.number)}</h1><p>Dibuat ${timestamp(r.created_at)} · Versi ${r.version}</p></div>${badge(r.status)}</div>
    <div class="detail-grid"><section class="panel"><div class="panel-head"><h2>Informasi pengajuan</h2>${canEdit ? `<button class="btn sm" id="edit-request">${icon("edit")} Edit draft</button>` : ""}</div>
      <div class="workflow"><span class="done"><b>1</b> Draft</span><i></i><span class="${r.status !== "DRAFT" ? "done" : ""}"><b>2</b> Diajukan</span><i></i><span class="${["APPROVED", "REJECTED"].includes(r.status) ? "done" : ""}"><b>3</b> Keputusan</span></div>
      <dl class="detail-meta"><div><dt>Pemohon</dt><dd>${esc(r.requester_name)}<br><small>${esc(r.requester_email)}</small></dd></div><div><dt>Tanggal pengajuan</dt><dd>${date(r.request_date)}</dd></div><div class="detail-purpose"><dt>Keperluan pembelian</dt><dd>${esc(r.purpose)}</dd></div></dl>
      <div class="table-scroll"><table class="detail-table"><thead><tr><th>Barang</th><th class="num">Jumlah</th><th class="num">Harga satuan</th><th class="num">Subtotal</th></tr></thead><tbody>
        ${r.items.length ? r.items.map((item) => `<tr><td>${esc(item.name)}</td><td class="num">${item.quantity}</td><td class="num">${money(item.unit_price_rupiah)}</td><td class="num amount">${money(item.line_total_rupiah)}</td></tr>`).join("") : '<tr><td colspan="4" class="muted">Draft ini belum memiliki barang.</td></tr>'}
      </tbody></table></div><div class="total-row"><div>Total pengajuan<br><small>${r.items.length} barang · IDR</small></div><strong>${money(r.total_rupiah)}</strong></div>
      <div class="detail-actions">${
        canEdit || canDecide
          ? `<label class="field">${canDecide ? "Komentar / alasan penolakan" : "Catatan pengajuan (opsional)"}<textarea id="action-comment" maxlength="1000" placeholder="${canDecide ? "Alasan wajib diisi untuk menolak pengajuan…" : "Tambahkan konteks untuk manajer…"}"></textarea></label><p>${canDecide ? "Pastikan kebutuhan dan nominal sesuai sebelum memberikan keputusan. Keputusan akhir tidak dapat diubah." : "Setelah diajukan, detail barang tidak dapat diubah. Pastikan semua kebutuhan sudah sesuai."}</p>
        <div id="action-error" class="form-error" role="alert" hidden></div><div class="action-buttons">${canEdit ? `<button class="btn primary" data-action="submit">${icon("arrow")} Ajukan untuk persetujuan</button>` : `<button class="btn primary" data-action="approve">${icon("check")} Setujui pengajuan</button><button class="btn danger" data-action="reject">${icon("close")} Tolak pengajuan</button>`}</div>`
          : `<p>${r.status === "SUBMITTED" ? "Pengajuan sedang menunggu keputusan manajer. Pemohon tidak dapat menyetujui pengajuannya sendiri." : r.status === "DRAFT" ? "Draft hanya dapat diubah dan diajukan oleh pemiliknya." : "Pengajuan ini sudah memiliki keputusan akhir. Status dan detail barang tidak dapat diubah."}</p>`
      }</div>
    </section><aside><section class="panel"><div class="panel-head"><h2>Riwayat aktivitas</h2><small>${r.history.length} aktivitas</small></div><div class="history">
      ${[...r.history]
        .reverse()
        .map(
          (h) =>
            `<article class="history-item ${h.action}"><h3>${actionLabels[h.action]}</h3><p>${esc(h.actor_name)} · ${h.actor_role === "MANAGER" ? "Manajer" : "Karyawan"}</p><time datetime="${esc(h.occurred_at)}">${timestamp(h.occurred_at)}</time>${h.comment ? `<p class="history-comment">${esc(h.comment)}</p>` : ""}</article>`,
        )
        .join("")}
      </div><div class="history-note">${icon("shield")} Aktivitas tersimpan otomatis bersama perubahan pengajuan.</div></section><p class="version-note">Versi ${r.version} · Pembaruan terakhir ${timestamp(r.updated_at)}</p></aside></div>`);
  document.querySelector("#back").addEventListener("click", async () => {
    try {
      await loadList();
    } catch (e) {
      toast(e.message, true);
    }
  });
  document
    .querySelector("#edit-request")
    ?.addEventListener("click", () => openEditor(r));
  document
    .querySelectorAll("[data-action]")
    .forEach((button) =>
      button.addEventListener("click", () => decide(button.dataset.action)),
    );
}
async function decide(action, request = current, fromList = false) {
  const labels = {
    submit: [
      "Ajukan untuk persetujuan?",
      "Setelah diajukan, detail barang tidak dapat diubah.",
      "Ya, ajukan",
    ],
    approve: [
      "Setujui pengajuan ini?",
      "Pastikan kebutuhan dan nominal sudah sesuai. Persetujuan ini bersifat final.",
      "Ya, setujui",
    ],
    reject: [
      "Tolak pengajuan ini?",
      "Berikan alasan penolakan. Keputusan ini bersifat final dan tidak dapat diubah.",
      "Ya, tolak",
    ],
  };
  const [title, description, confirmLabel] = labels[action];
  try {
    const confirmed = await confirmAction({
      title,
      description,
      confirmLabel,
      danger: action === "reject",
      request,
      comment: {
        required: action === "reject",
        value: fromList
          ? ""
          : (document.querySelector("#action-comment")?.value ?? ""),
      },
      onConfirm: (comment) =>
        api(`/requests/${request.id}/${action}`, {
          method: "POST",
          body: JSON.stringify({ version: request.version, comment }),
        }),
    });
    if (!confirmed) return;
    requests = await api("/requests");
    if (fromList) renderList();
    else {
      current = confirmed.value;
      renderDetail();
    }
    toast(
      action === "submit"
        ? "Pengajuan berhasil dikirim untuk persetujuan."
        : "Keputusan berhasil disimpan.",
    );
  } catch (error) {
    if (error.code === "VERSION_CONFLICT" || error.code === "INVALID_STATUS") {
      if (fromList) await loadList();
      else await loadDetail(request.id);
      toast(`${error.message} Data terbaru sudah dimuat.`, true);
    } else toast(error.message, true);
  }
}

function draftPayload(form) {
  return {
    purpose: form.purpose.value,
    request_date: form.request_date.value,
    items: [...document.querySelectorAll("#item-rows tr")].map((row) => ({
      name: row.querySelector(".item-name").value,
      quantity: Number(row.querySelector(".item-qty").value),
      unit_price_rupiah: Number(row.querySelector(".item-price").value),
    })),
    ...(editing ? { version: editing.version } : {}),
  };
}

async function closeEditor() {
  if (
    JSON.stringify(draftPayload(document.querySelector("#request-form"))) !==
    editorSnapshot
  ) {
    await confirmAction({
      title: "Buang perubahan draft?",
      description:
        "Perubahan yang belum disimpan akan hilang jika Anda menutup form ini.",
      confirmLabel: "Ya, buang perubahan",
      danger: true,
      onConfirm: () => dialog.close(),
    });
  } else dialog.close();
}
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeEditor();
});

function openEditor(request = null) {
  editing = request;
  const items = request?.items ?? [
    { name: "", quantity: 1, unit_price_rupiah: 0 },
  ];
  dialog.innerHTML = `<form id="request-form" novalidate><div class="modal-head"><div><h2 id="editor-title">${request ? "Edit draft pengajuan" : "Buat pengajuan baru"}</h2><p>Mulai dari kebutuhan tim. Simpan sebagai draft terlebih dahulu.</p></div><button class="btn quiet" type="button" id="close-editor" aria-label="Tutup form">${icon("close")}</button></div>
    <div class="modal-body"><div id="editor-error" class="form-error" role="alert" hidden></div><div class="form-grid">
      <label class="field">Keperluan pembelian<input name="purpose" aria-label="Keperluan pembelian" required maxlength="500" aria-describedby="purpose-error" placeholder="Contoh: Perlengkapan kerja tim Engineering" value="${esc(request?.purpose ?? "")}"><small id="purpose-error" class="input-error" hidden></small></label>
      <label class="field">Tanggal request<input name="request_date" aria-label="Tanggal request" type="date" required aria-describedby="date-error" value="${request?.request_date ?? today()}"><small id="date-error" class="input-error" hidden></small></label></div>
      <div class="items-label">Daftar barang <small>· Harga dalam rupiah penuh · <span id="item-count" aria-live="polite"></span></small></div><div class="table-scroll"><table class="editor-table"><thead><tr><th>Nama barang</th><th>Jumlah</th><th>Harga satuan</th><th class="num">Subtotal</th><th></th></tr></thead><tbody id="item-rows">${items.map(itemRow).join("")}</tbody></table></div>
      <p id="empty-items-note" class="empty-items-note" hidden>Belum ada barang. Draft boleh disimpan kosong; tambahkan minimal satu barang sebelum submit.</p>
      <button class="btn quiet sm add-item" type="button" id="add-item">${icon("plus")} Tambah barang</button><div class="editor-total"><span>Estimasi total <small>· Diverifikasi server saat disimpan</small></span><strong id="editor-total" aria-live="polite" aria-atomic="true">Rp0</strong></div>
      <div id="editor-limit-error" class="form-error" role="alert" tabindex="-1" hidden>Total request maksimal Rp1 triliun.</div>
    </div><div class="modal-foot"><small>Draft boleh disimpan tanpa barang. Minimal satu barang diperlukan untuk submit.</small><div class="action-buttons"><button class="btn" type="button" id="cancel-editor">Batal</button><button class="btn primary" type="submit">Simpan draft ${icon("arrow")}</button></div></div></form>`;
  document
    .querySelector("#close-editor")
    .addEventListener("click", closeEditor);
  document
    .querySelector("#cancel-editor")
    .addEventListener("click", closeEditor);
  document.querySelector("#add-item").addEventListener("click", () => {
    if (document.querySelectorAll("#item-rows tr").length >= 100)
      return toast("Maksimal 100 barang per pengajuan.", true);
    document
      .querySelector("#item-rows")
      .insertAdjacentHTML(
        "beforeend",
        itemRow({ name: "", quantity: 1, unit_price_rupiah: 0 }),
      );
    updateEditorTotal();
    const name = document.querySelector("#item-rows tr:last-child .item-name");
    validateField(name, true);
    focusField(name);
  });
  document.querySelector("#item-rows").addEventListener("click", async (e) => {
    const button = e.target.closest("[data-remove]");
    if (button) {
      const row = button.closest("tr");
      const nextField =
        row.nextElementSibling?.querySelector(".item-name") ??
        row.previousElementSibling?.querySelector(".item-name") ??
        document.querySelector("#add-item");
      await confirmAction({
        title: "Hapus barang dari draft?",
        description: `Barang ${row.querySelector(".item-name").value.trim() || "ini"} akan dihapus dari form. Perubahan berlaku setelah draft disimpan.`,
        confirmLabel: "Ya, hapus barang",
        danger: true,
        returnFocus: (confirmed) => (confirmed ? nextField : button),
        onConfirm: () => {
          row.remove();
          updateEditorTotal();
        },
      });
    }
  });
  const form = document.querySelector("#request-form");
  form.addEventListener("input", (event) => {
    if (!event.target.matches("input")) return;
    validateField(event.target, true);
    form
      .querySelectorAll(".item-qty, .item-price")
      .forEach((input) => validateField(input));
    document.querySelector("#editor-error").hidden = true;
    updateEditorTotal();
  });
  form.addEventListener("focusout", (event) => {
    if (event.target.matches("input")) validateField(event.target, true);
  });
  form.addEventListener("keydown", (event) => {
    if (
      event.key !== "Enter" ||
      event.isComposing ||
      !event.target.matches(".editor-table input")
    )
      return;
    event.preventDefault();
    if (!validateField(event.target, true)) return focusField(event.target);
    const inputs = [...form.querySelectorAll(".editor-table input")];
    focusField(
      inputs[inputs.indexOf(event.target) + 1] ??
        document.querySelector("#add-item"),
    );
  });
  form.addEventListener("submit", saveDraft);
  updateEditorTotal();
  editorSnapshot = JSON.stringify(
    draftPayload(document.querySelector("#request-form")),
  );
  dialog.showModal();
  focusField(form.elements.purpose);
}
function itemRow(item) {
  const key = ++itemSequence;
  return `<tr><td><input class="item-name" aria-label="Nama barang" aria-describedby="name-error-${key}" placeholder="Nama barang" value="${esc(item.name)}" maxlength="150" required><small id="name-error-${key}" class="input-error" hidden></small></td><td><input class="item-qty" aria-label="Jumlah barang" aria-describedby="qty-error-${key}" type="number" inputmode="numeric" min="1" max="1000000" step="1" value="${item.quantity}" required><small id="qty-error-${key}" class="input-error" hidden></small></td><td><input class="item-price" aria-label="Harga satuan rupiah" aria-describedby="price-error-${key}" type="number" inputmode="numeric" min="0" max="1000000000000" step="1" value="${item.unit_price_rupiah}" placeholder="0" required><small id="price-error-${key}" class="input-error" hidden></small></td><td class="num item-subtotal"></td><td><button class="remove-item" type="button" data-remove aria-label="Hapus barang">${icon("close")}</button></td></tr>`;
}

const numberValue = (input) =>
  input.value.trim() === "" || input.validity.badInput
    ? NaN
    : Number(input.value);

function validateField(input, show = false) {
  input.setCustomValidity("");
  let message = "";
  if (
    (input.name === "purpose" || input.matches(".item-name")) &&
    !input.value.trim()
  )
    message =
      input.name === "purpose"
        ? "Keperluan wajib diisi."
        : "Nama barang wajib diisi.";
  else if (
    input.name === "request_date" &&
    (!input.value || !input.validity.valid)
  )
    message = "Pilih tanggal request yang valid.";
  else if (input.matches(".item-qty")) {
    const quantity = numberValue(input);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1_000_000)
      message = "Jumlah harus bilangan bulat 1–1.000.000.";
  } else if (input.matches(".item-price")) {
    const price = numberValue(input);
    const quantity = numberValue(
      input.closest("tr").querySelector(".item-qty"),
    );
    if (!Number.isSafeInteger(price) || price < 0 || price > MAX_MONEY)
      message = "Harga harus rupiah penuh antara 0 dan 1 triliun.";
    else if (
      Number.isSafeInteger(quantity) &&
      quantity > 0 &&
      quantity * price > MAX_MONEY
    )
      message = "Subtotal barang maksimal Rp1 triliun.";
  }
  if (!message && !input.validity.valid)
    message = "Periksa nilai pada field ini.";
  input.setCustomValidity(message);
  if (show) input.dataset.touched = "true";
  const visible = input.dataset.touched === "true";
  input.setAttribute("aria-invalid", String(visible && !!message));
  input.classList.toggle("invalid", visible && !!message);
  const hint = document.getElementById(input.getAttribute("aria-describedby"));
  if (hint) {
    hint.textContent = message;
    hint.hidden = !visible || !message;
  }
  return !message;
}

function updateEditorTotal() {
  let total = 0;
  const rows = document.querySelectorAll("#item-rows tr");
  rows.forEach((row) => {
    const quantity = numberValue(row.querySelector(".item-qty"));
    const price = numberValue(row.querySelector(".item-price"));
    const subtotal = quantity * price;
    const valid =
      row.querySelector(".item-name").value.trim() &&
      Number.isSafeInteger(quantity) &&
      quantity >= 1 &&
      quantity <= 1_000_000 &&
      Number.isSafeInteger(price) &&
      price >= 0 &&
      price <= MAX_MONEY &&
      subtotal <= MAX_MONEY;
    row.querySelector(".item-subtotal").textContent = valid
      ? money(subtotal)
      : "—";
    if (valid) total += subtotal;
  });
  document.querySelector("#editor-total").textContent = money(total);
  document.querySelector("#editor-limit-error").hidden = total <= MAX_MONEY;
  document.querySelector("#empty-items-note").hidden = rows.length > 0;
  document.querySelector("#item-count").textContent =
    `${rows.length} / 100 barang`;
  document.querySelector("#add-item").disabled = rows.length >= 100;
  return total;
}
async function saveDraft(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = [...form.querySelectorAll("input")];
  fields.forEach((input) => validateField(input, true));
  const total = updateEditorTotal();
  const firstInvalid = fields.find((input) => !input.validity.valid);
  if (firstInvalid || total > MAX_MONEY) {
    const error = document.querySelector("#editor-error");
    error.textContent = "Draft belum disimpan. Periksa field yang ditandai.";
    error.hidden = false;
    focusField(firstInvalid ?? document.querySelector("#editor-limit-error"));
    return;
  }
  const payload = draftPayload(form);
  const errorBox = document.querySelector("#editor-error");
  errorBox.hidden = true;
  try {
    const confirmed = await confirmAction({
      title: editing ? "Simpan perubahan draft?" : "Simpan draft baru?",
      description:
        "Periksa kembali data pengajuan sebelum menyimpannya. Draft masih dapat diedit sebelum diajukan.",
      confirmLabel: "Ya, simpan draft",
      request: {
        number: editing?.number ?? "Draft baru",
        requester_name: user.name,
        purpose: payload.purpose,
        total_rupiah: payload.items.reduce(
          (sum, item) => sum + item.quantity * item.unit_price_rupiah,
          0,
        ),
      },
      onConfirm: () =>
        api(editing ? `/requests/${editing.id}` : "/requests", {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify(payload),
        }),
    });
    if (!confirmed) return;
    current = confirmed.value;
    dialog.close();
    requests = await api("/requests");
    renderDetail();
    toast("Draft berhasil disimpan.");
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
    errorBox.scrollIntoView({ block: "nearest" });
  }
}

try {
  user = await api("/auth/me");
  await loadList();
} catch {
  renderLogin();
}

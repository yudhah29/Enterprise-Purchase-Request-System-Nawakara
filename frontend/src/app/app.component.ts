import { Component, ViewChild, inject, OnInit } from "@angular/core";
import { ApiService, ApiError } from "./api.service";
import { ConfirmationService } from "./confirmation.service";
import { ConfirmationComponent } from "./confirmation.component";
import { EditorComponent } from "./editor.component";
import { LoginComponent } from "./login.component";
import { RequestListComponent } from "./request-list.component";
import { RequestDetailComponent } from "./request-detail.component";
import { IconComponent } from "./icon.component";
import { Action, PurchaseRequest, date, initials } from "./models";
@Component({
  selector: "app-root",
  standalone: true,
  imports: [
    LoginComponent,
    IconComponent,
    RequestListComponent,
    RequestDetailComponent,
    EditorComponent,
    ConfirmationComponent,
  ],
  templateUrl: "./app.component.html",
})
export class AppComponent implements OnInit {
  api = inject(ApiService);
  private confirm = inject(ConfirmationService);
  @ViewChild(EditorComponent) editor!: EditorComponent;
  requests: PurchaseRequest[] = [];
  current: PurchaseRequest | null = null;
  queue = false;
  boot = true;
  message = "";
  messageError = false;
  private timer?: ReturnType<typeof setTimeout>;
  date = date;
  initials = initials;
  now = new Date();
  get waiting() {
    return this.requests.filter(
      (r) => r.status === "SUBMITTED" && r.requester_id !== this.api.user()?.id,
    ).length;
  }
  async ngOnInit() {
    try {
      await this.api.me();
      await this.refresh();
    } catch {
    } finally {
      this.boot = false;
    }
  }
  toast(message: string, error = false) {
    clearTimeout(this.timer);
    this.message = message;
    this.messageError = error;
    this.timer = setTimeout(() => (this.message = ""), error ? 7000 : 4000);
  }
  async refresh() {
    try {
      this.requests = await this.api.list();
    } catch (e) {
      this.toast((e as Error).message, true);
    }
  }
  async logged() {
    this.boot = true;
    this.message = "";
    this.current = null;
    this.queue = false;
    try {
      await this.refresh();
    } finally {
      this.boot = false;
    }
  }
  async navigate(queue = false) {
    this.queue = queue;
    this.current = null;
    await this.refresh();
  }
  async detail(id: number) {
    try {
      this.current = await this.api.detail(id);
    } catch (e) {
      this.toast((e as Error).message, true);
    }
  }
  async saved(request: PurchaseRequest) {
    this.current = request;
    await this.refresh();
    this.toast("Draft berhasil disimpan.");
  }
  async logout() {
    try {
      const confirmed = await this.confirm.open(
        {
          title: "Keluar dari workspace?",
          description:
            "Anda perlu masuk kembali untuk melanjutkan pengelolaan pengajuan.",
          label: "Ya, keluar",
        },
        () => this.api.logout(),
      );
      if (confirmed) {
        this.requests = [];
        this.current = null;
        this.message = "";
      }
    } catch (e) {
      this.toast((e as Error).message, true);
    }
  }
  async decide(
    event: { request: PurchaseRequest; action: Action; comment?: string },
    fromList = false,
  ) {
    const { request, action } = event;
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
    const [title, description, label] = labels[action];
    try {
      const result = await this.confirm.open(
        {
          title,
          description,
          label,
          danger: action === "reject",
          request,
          comment: {
            required: action === "reject",
            value: event.comment ?? "",
          },
        },
        (comment) => this.api.decide(request, action, comment),
      );
      if (!result) return;
      if (!fromList) this.current = result.value;
      await this.refresh();
      this.toast(
        action === "submit"
          ? "Pengajuan berhasil dikirim untuk persetujuan."
          : "Keputusan berhasil disimpan.",
      );
    } catch (e) {
      const error = e as ApiError;
      if (["VERSION_CONFLICT", "INVALID_STATUS"].includes(error.code)) {
        if (fromList) await this.refresh();
        else await this.detail(request.id);
        this.toast(error.message + " Data terbaru sudah dimuat.", true);
      } else this.toast(error.message, true);
    }
  }
}

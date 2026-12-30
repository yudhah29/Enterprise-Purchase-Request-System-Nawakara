import {
  Component,
  EventEmitter,
  Output,
  ViewChild,
  ElementRef,
  AfterViewInit,
  inject,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { ApiService } from "./api.service";
import { IconComponent } from "./icon.component";
@Component({
  selector: "app-login",
  standalone: true,
  imports: [FormsModule, IconComponent],
  template: ` <main class="login">
    <section class="login-story">
      <div class="brand">
        <span class="brand-icon"><app-icon name="logo" /></span>procura<span
          class="muted"
          >.</span
        >
      </div>
      <div>
        <div class="eyebrow">A little structure. A lot of clarity.</div>
        <h1>Pengadaan yang rapi.<br /><em>Keputusan yang pasti.</em></h1>
        <p>
          Dari kebutuhan pertama hingga persetujuan akhir. Satu tempat untuk
          setiap pengajuan pembelian tim Anda.
        </p>
        <div class="story-flow">
          <span>01 &nbsp; Buat pengajuan</span><app-icon name="arrow" /><span
            >02 &nbsp; Tinjau</span
          ><app-icon name="arrow" /><span>03 &nbsp; Setujui</span>
        </div>
      </div>
      <div class="story-foot">
        PROCURA WORKSPACE &nbsp; / &nbsp; ENTERPRISE PURCHASE REQUEST
      </div>
    </section>
    <section class="login-main">
      <div class="login-box">
        <div class="eyebrow muted">Selamat datang kembali</div>
        <h2>Masuk ke workspace</h2>
        <p>
          Kelola kebutuhan tim dan pantau setiap persetujuan dengan lebih mudah.
        </p>
        <form (ngSubmit)="login()" #form="ngForm">
          <div class="form-error" role="alert" [hidden]="!error">
            {{ error }}
          </div>
          <label class="field"
            >Email kerja<input
              #emailField
              type="email"
              name="email"
              [(ngModel)]="email"
              placeholder="nama@perusahaan.com"
              autocomplete="username"
              required
              maxlength="254" /></label
          ><label class="field"
            >Password<input
              type="password"
              name="password"
              [(ngModel)]="password"
              placeholder="Masukkan password"
              autocomplete="current-password"
              required
              maxlength="200" /></label
          ><button
            #submit
            class="btn primary full"
            type="submit"
            [disabled]="busy || form.invalid"
          >
            {{ busy ? "Memproses…" : "Masuk ke workspace" }}
            <app-icon name="arrow" />
          </button>
        </form>
        <div class="demo-box">
          <div class="eyebrow muted">Coba workspace demo</div>
          <p>Pilih peran untuk mengisi akun contoh, lalu klik Masuk.</p>
          <div class="demo-buttons">
            <button class="btn sm" (click)="demo(false)">
              <app-icon name="file" /> Karyawan</button
            ><button class="btn sm" (click)="demo(true)">
              <app-icon name="shield" /> Manajer
            </button>
          </div>
        </div>
      </div>
    </section>
  </main>`,
})
export class LoginComponent implements AfterViewInit {
  private api = inject(ApiService);
  @Output() logged = new EventEmitter<void>();
  @ViewChild("emailField") emailField!: ElementRef<HTMLInputElement>;
  @ViewChild("submit") submit!: ElementRef<HTMLButtonElement>;
  email = "";
  password = "";
  error = "";
  busy = false;
  ngAfterViewInit() {
    this.emailField.nativeElement.focus();
  }
  demo(manager: boolean) {
    this.email = manager ? "ratna@example.com" : "yudha@example.com";
    this.password = manager ? "Manager123!" : "Employee123!";
    setTimeout(() => this.submit.nativeElement.focus());
  }
  async login() {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    try {
      await this.api.login(this.email, this.password);
      this.logged.emit();
    } catch (e) {
      this.error = (e as Error).message;
    } finally {
      this.busy = false;
    }
  }
}

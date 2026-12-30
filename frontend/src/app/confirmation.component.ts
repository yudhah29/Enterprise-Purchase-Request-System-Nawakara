import {
  Component,
  ElementRef,
  ViewChild,
  effect,
  inject,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { ConfirmationService } from "./confirmation.service";
import { IconComponent } from "./icon.component";
import { money } from "./models";
import { ApiError } from "./api.service";
@Component({
  selector: "app-confirmation",
  standalone: true,
  imports: [FormsModule, IconComponent],
  template: ` <dialog
    #modal
    id="confirmation"
    class="confirmation"
    aria-labelledby="confirmation-title"
    aria-describedby="confirmation-description"
    (cancel)="cancel($event)"
  >
    @if (confirm.config(); as c) {
      <form (ngSubmit)="submit()" #form="ngForm">
        <div class="confirmation-body">
          <span class="confirmation-icon" [class.danger]="c.danger"
            ><app-icon [name]="c.danger ? 'close' : 'shield'"
          /></span>
          <h2 id="confirmation-title">{{ c.title }}</h2>
          <p id="confirmation-description">{{ c.description }}</p>
          @if (c.request; as r) {
            <dl class="confirmation-summary">
              <div>
                <dt>Nomor pengajuan</dt>
                <dd>{{ r.number }}</dd>
              </div>
              <div>
                <dt>Pemohon</dt>
                <dd>{{ r.requester_name }}</dd>
              </div>
              <div>
                <dt>Keperluan</dt>
                <dd>{{ r.purpose }}</dd>
              </div>
              <div>
                <dt>Total</dt>
                <dd>{{ money(r.total_rupiah) }}</dd>
              </div>
            </dl>
          }
          @if (c.comment) {
            <label class="field"
              >{{
                c.comment.required ? "Alasan penolakan" : "Komentar (opsional)"
              }}<textarea
                #reason
                id="confirmation-comment"
                name="comment"
                [(ngModel)]="comment"
                [required]="c.comment.required"
                [attr.aria-invalid]="invalid"
                [disabled]="confirm.busy()"
                maxlength="1000"
                (input)="invalid = false"
              ></textarea>
            </label>
          }
          @if (invalid) {
            <p class="input-error">Alasan penolakan wajib diisi.</p>
          }
          <div
            id="confirmation-error"
            class="form-error"
            role="alert"
            [hidden]="!confirm.error()"
          >
            {{ confirm.error() }}
          </div>
        </div>
        <div class="confirmation-footer">
          <button
            type="button"
            class="btn"
            id="confirmation-cancel"
            [disabled]="confirm.busy()"
            (click)="complete()"
            autofocus
          >
            Batal</button
          ><button
            class="btn"
            [class.primary]="!c.danger"
            [class.danger-solid]="c.danger"
            type="submit"
            [disabled]="confirm.busy()"
          >
            {{ confirm.busy() ? "Memproses…" : c.label }}
          </button>
        </div>
      </form>
    }
  </dialog>`,
})
export class ConfirmationComponent {
  confirm = inject(ConfirmationService);
  money = money;
  comment = "";
  invalid = false;
  @ViewChild("modal", { static: true }) modal!: ElementRef<HTMLDialogElement>;
  constructor() {
    effect(() => {
      const c = this.confirm.config();
      if (c)
        setTimeout(() => {
          this.comment = c.comment?.value ?? "";
          this.invalid = false;
          this.modal.nativeElement.showModal();
          if (c.comment?.required)
            this.modal.nativeElement
              .querySelector<HTMLTextAreaElement>("textarea")
              ?.focus();
        }, 0);
    });
  }
  cancel(event: Event) {
    event.preventDefault();
    if (!this.confirm.busy()) this.complete();
  }
  complete(result: { value: unknown } | null = null, error?: unknown) {
    // Resolve synchronously after closing: delayed native close events must not affect a new modal.
    this.modal.nativeElement.close();
    this.confirm.finish(result, error);
  }
  async submit() {
    if (this.confirm.busy()) return;
    if (this.confirm.config()?.comment?.required && !this.comment.trim()) {
      this.invalid = true;
      this.modal.nativeElement
        .querySelector<HTMLTextAreaElement>("textarea")
        ?.focus();
      return;
    }
    this.confirm.busy.set(true);
    this.confirm.error.set("");
    try {
      const value = await this.confirm.action(this.comment.trim());
      this.complete({ value });
    } catch (e) {
      const error = e as ApiError;
      if (
        ["VERSION_CONFLICT", "INVALID_STATUS", "UNAUTHENTICATED"].includes(
          error.code,
        )
      ) {
        this.complete(null, e);
      } else this.confirm.error.set(error.message);
    } finally {
      this.confirm.busy.set(false);
    }
  }
}

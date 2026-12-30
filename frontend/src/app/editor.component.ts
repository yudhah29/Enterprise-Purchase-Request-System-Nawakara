import {
  Component,
  ViewChild,
  ElementRef,
  EventEmitter,
  Output,
  inject,
  ChangeDetectorRef,
} from "@angular/core";
import {
  ReactiveFormsModule,
  FormArray,
  FormBuilder,
  Validators,
  AbstractControl,
} from "@angular/forms";
import { ApiService } from "./api.service";
import { ConfirmationService } from "./confirmation.service";
import { IconComponent } from "./icon.component";
import { Draft, PurchaseRequest, money, today } from "./models";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
const nonblank = (c: AbstractControl) =>
  typeof c.value === "string" && !c.value.trim() ? { required: true } : null;
@Component({
  selector: "app-editor",
  standalone: true,
  imports: [ReactiveFormsModule, IconComponent],
  templateUrl: "./editor.component.html",
})
export class EditorComponent {
  private fb = inject(FormBuilder);
  private cdr = inject(ChangeDetectorRef);
  private api = inject(ApiService);
  private confirm = inject(ConfirmationService);
  @ViewChild("modal", { static: true }) modal!: ElementRef<HTMLDialogElement>;
  @Output() saved = new EventEmitter<PurchaseRequest>();
  form = this.fb.group({
    purpose: ["", [Validators.required, nonblank, Validators.maxLength(500)]],
    request_date: [today(), Validators.required],
    items: this.fb.array([]),
  });
  request: PurchaseRequest | null = null;
  snapshot = "";
  error = "";
  money = money;
  constructor() {
    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => (this.error = ""));
  }
  get items(): FormArray {
    return this.form.get("items") as FormArray;
  }
  touch(index: number, key: string) {
    this.items.at(index).get(key)!.markAsTouched();
    this.error = "";
  }
  row(item = { name: "", quantity: 1, unit_price_rupiah: 0 }) {
    return this.fb.group(
      {
        name: [
          item.name,
          [Validators.required, nonblank, Validators.maxLength(150)],
        ],
        quantity: [
          item.quantity,
          [
            Validators.required,
            Validators.min(1),
            Validators.max(1000000),
            Validators.pattern(/^\d+$/),
          ],
        ],
        unit_price_rupiah: [
          item.unit_price_rupiah,
          [
            Validators.required,
            Validators.min(0),
            Validators.max(1000000000000),
            Validators.pattern(/^\d+$/),
          ],
        ],
      },
      {
        validators: (group) =>
          Number(group.get("quantity")?.value) *
            Number(group.get("unit_price_rupiah")?.value) >
          1000000000000
            ? { lineLimit: true }
            : null,
      },
    );
  }
  open(request: PurchaseRequest | null = null) {
    this.request = request;
    this.error = "";
    this.form.reset({
      purpose: request?.purpose ?? "",
      request_date: request?.request_date ?? today(),
    });
    this.items.clear();
    for (const item of request?.items ?? [
      { name: "", quantity: 1, unit_price_rupiah: 0 },
    ])
      this.items.push(this.row(item));
    this.snapshot = JSON.stringify(this.form.getRawValue());
    this.cdr.detectChanges();
    this.modal.nativeElement.showModal();
    this.focus(this.modal.nativeElement.querySelector("input[name=purpose]"));
  }
  focus(el: Element | null) {
    if (el instanceof HTMLElement) {
      el.focus();
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  add() {
    if (this.items.length >= 100) return;
    const row = this.row();
    row.get("name")!.markAsTouched();
    this.items.push(row);
    this.cdr.detectChanges();
    this.focus(
      this.modal.nativeElement.querySelector(
        "#item-rows tr:last-child .item-name",
      ),
    );
  }
  async remove(index: number) {
    const item = this.items.at(index).value;
    const result = await this.confirm.open(
      {
        title: "Hapus barang dari draft?",
        description: `Barang ${item.name?.trim() || "ini"} akan dihapus dari form. Perubahan berlaku setelah draft disimpan.`,
        label: "Ya, hapus barang",
        danger: true,
      },
      async () => true,
    );
    if (result) {
      this.items.removeAt(index);
      this.cdr.detectChanges();
      const rows = this.modal.nativeElement.querySelectorAll(".item-name");
      this.focus(
        rows[Math.min(index, rows.length - 1)] ??
          this.modal.nativeElement.querySelector("#add-item"),
      );
    }
  }
  async close(event?: Event) {
    event?.preventDefault();
    if (JSON.stringify(this.form.getRawValue()) !== this.snapshot) {
      const result = await this.confirm.open(
        {
          title: "Buang perubahan draft?",
          description:
            "Perubahan yang belum disimpan akan hilang jika Anda menutup form ini.",
          label: "Ya, buang perubahan",
          danger: true,
        },
        async () => true,
      );
      if (!result) return;
    }
    this.modal.nativeElement.close();
  }
  bad(index: number, key: string) {
    const c = this.items.at(index).get(key)!;
    return (
      c.touched &&
      (c.invalid ||
        (key === "unit_price_rupiah" &&
          this.items.at(index).hasError("lineLimit")))
    );
  }
  subtotal(index: number): number | null {
    const row = this.items.at(index);
    if (row.invalid) return null;
    return row.value.quantity * row.value.unit_price_rupiah;
  }
  get total() {
    return this.items.controls.reduce(
      (sum, _, i) => sum + (this.subtotal(i) ?? 0),
      0,
    );
  }
  next(event: Event, index: number, key: string) {
    event.preventDefault();
    const control = this.items.at(index).get(key)!;
    control.markAsTouched();
    if (
      control.invalid ||
      (key === "unit_price_rupiah" &&
        this.items.at(index).hasError("lineLimit"))
    )
      return;
    const inputs = [
      ...this.modal.nativeElement.querySelectorAll(".editor-table input"),
    ];
    const at = inputs.indexOf(event.target as Element);
    this.focus(
      inputs[at + 1] ?? this.modal.nativeElement.querySelector("#add-item"),
    );
  }
  async save() {
    this.form.markAllAsTouched();
    this.cdr.detectChanges();
    if (this.form.invalid || this.total > 1000000000000) {
      this.error = "Draft belum disimpan. Periksa field yang ditandai.";
      this.focus(
        this.modal.nativeElement.querySelector("[aria-invalid=true]") ??
          this.modal.nativeElement.querySelector("#editor-limit-error"),
      );
      return;
    }
    const draft = {
      ...this.form.getRawValue(),
      ...(this.request ? { version: this.request.version } : {}),
    } as Draft;
    try {
      const result = await this.confirm.open(
        {
          title: this.request
            ? "Simpan perubahan draft?"
            : "Simpan draft baru?",
          description:
            "Periksa kembali data pengajuan sebelum menyimpannya. Draft masih dapat diedit sebelum diajukan.",
          label: "Ya, simpan draft",
          request: {
            number: this.request?.number ?? "Draft baru",
            requester_name: this.api.user()!.name,
            purpose: draft.purpose,
            total_rupiah: this.total,
          },
        },
        () => this.api.save(draft, this.request?.id),
      );
      if (result) {
        this.modal.nativeElement.close();
        this.saved.emit(result.value);
      }
    } catch (e) {
      this.error = (e as Error).message;
    }
  }
}

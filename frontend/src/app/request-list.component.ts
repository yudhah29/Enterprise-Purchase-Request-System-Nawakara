import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { IconComponent } from "./icon.component";
import {
  Actor,
  PurchaseRequest,
  Action,
  statusLabels,
  money,
  date,
  initials,
  Status,
} from "./models";
@Component({
  selector: "app-request-list",
  standalone: true,
  imports: [FormsModule, IconComponent],
  templateUrl: "./request-list.component.html",
})
export class RequestListComponent implements OnChanges {
  @Input({ required: true }) user!: Actor;
  @Input() requests: PurchaseRequest[] = [];
  @Input() queue = false;
  @Output() create = new EventEmitter<void>();
  @Output() detail = new EventEmitter<number>();
  @Output() refresh = new EventEmitter<void>();
  @Output() decision = new EventEmitter<{
    request: PurchaseRequest;
    action: Action;
  }>();
  filter = "ALL";
  search = "";
  money = money;
  date = date;
  initials = initials;
  labels = statusLabels;
  filters = [
    { key: "ALL", label: "Semua" },
    ...Object.entries(statusLabels).map(([key, label]) => ({ key, label })),
  ];
  ngOnChanges(changes: any) {
    if (changes.queue) {
      this.filter = "ALL";
      this.search = "";
    }
  }
  count(status: string) {
    return this.requests.filter((r) => r.status === status).length;
  }
  canDecide(r: PurchaseRequest) {
    return (
      this.user.role === "MANAGER" &&
      r.requester_id !== this.user.id &&
      r.status === "SUBMITTED"
    );
  }
  get rows() {
    const term = this.search.trim().toLowerCase();
    return this.requests.filter(
      (r) =>
        (!this.queue || this.canDecide(r)) &&
        (this.filter === "ALL" || r.status === this.filter) &&
        `${r.number} ${r.purpose} ${r.requester_name}`
          .toLowerCase()
          .includes(term),
    );
  }
}

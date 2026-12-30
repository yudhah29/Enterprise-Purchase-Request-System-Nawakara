import { Component, Input, Output, EventEmitter } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { IconComponent } from "./icon.component";
import {
  Actor,
  PurchaseRequest,
  Action,
  statusLabels,
  actionLabels,
  money,
  date,
  timestamp,
} from "./models";
@Component({
  selector: "app-request-detail",
  standalone: true,
  imports: [FormsModule, IconComponent],
  templateUrl: "./request-detail.component.html",
})
export class RequestDetailComponent {
  @Input({ required: true }) user!: Actor;
  @Input({ required: true }) request!: PurchaseRequest;
  @Output() back = new EventEmitter<void>();
  @Output() edit = new EventEmitter<PurchaseRequest>();
  @Output() decision = new EventEmitter<{
    request: PurchaseRequest;
    action: Action;
    comment: string;
  }>();
  comment = "";
  money = money;
  date = date;
  timestamp = timestamp;
  labels = statusLabels;
  actions = actionLabels;
  get canEdit() {
    return (
      this.request.requester_id === this.user.id &&
      this.request.status === "DRAFT"
    );
  }
  get canDecide() {
    return (
      this.user.role === "MANAGER" &&
      this.request.requester_id !== this.user.id &&
      this.request.status === "SUBMITTED"
    );
  }
  act(action: Action) {
    this.decision.emit({
      request: this.request,
      action,
      comment: this.comment,
    });
  }
}

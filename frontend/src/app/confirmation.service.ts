import { Injectable, signal } from "@angular/core";
import { RequestSummary } from "./models";
export interface Confirmation {
  title: string;
  description: string;
  label: string;
  danger?: boolean;
  request?: RequestSummary;
  comment?: { required: boolean; value?: string };
}
@Injectable({ providedIn: "root" })
export class ConfirmationService {
  config = signal<Confirmation | null>(null);
  busy = signal(false);
  error = signal("");
  action: (comment: string) => Promise<unknown> = async () => {};
  private resolve: (result: { value: unknown } | null) => void = () => {};
  private reject: (error: unknown) => void = () => {};
  open<T>(
    config: Confirmation,
    action: (comment: string) => Promise<T>,
  ): Promise<{ value: T } | null> {
    if (this.config()) return Promise.resolve(null);
    this.error.set("");
    this.busy.set(false);
    this.action = action;
    this.config.set(config);
    return new Promise((resolve, reject) => {
      this.resolve = resolve as typeof this.resolve;
      this.reject = reject;
    });
  }
  finish(result: { value: unknown } | null, error?: unknown) {
    this.config.set(null);
    this.busy.set(false);
    if (error) this.reject(error);
    else this.resolve(result);
  }
}

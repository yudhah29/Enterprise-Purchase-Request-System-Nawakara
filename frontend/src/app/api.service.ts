import { Injectable, inject, signal } from "@angular/core";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { Actor, Draft, PurchaseRequest, Action } from "./models";
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
@Injectable({ providedIn: "root" })
export class ApiService {
  private http = inject(HttpClient);
  user = signal<Actor | null>(null);
  private async call<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    try {
      const headers: Record<string, string> = this.user()
        ? { "X-CSRF-Token": this.user()!.csrf_token }
        : {};
      const result = await firstValueFrom(
        this.http.request<{ data: T }>(method, "/api" + path, {
          body,
          headers,
        }),
      );
      return result?.data;
    } catch (e) {
      const error = e as HttpErrorResponse;
      if (error.status === 401) this.user.set(null);
      throw new ApiError(
        error.error?.error?.code ?? "NETWORK_ERROR",
        error.error?.error?.message ?? "Tidak dapat menghubungi server.",
      );
    }
  }
  async me() {
    const user = await this.call<Actor>("GET", "/auth/me");
    this.user.set(user);
    return user;
  }
  async login(email: string, password: string) {
    const user = await this.call<Actor>("POST", "/auth/login", {
      email,
      password,
    });
    this.user.set(user);
    return user;
  }
  async logout() {
    await this.call<void>("POST", "/auth/logout");
    this.user.set(null);
  }
  list() {
    return this.call<PurchaseRequest[]>("GET", "/requests");
  }
  detail(id: number) {
    return this.call<PurchaseRequest>("GET", `/requests/${id}`);
  }
  save(draft: Draft, id?: number) {
    return this.call<PurchaseRequest>(
      id ? "PUT" : "POST",
      id ? `/requests/${id}` : "/requests",
      draft,
    );
  }
  decide(request: PurchaseRequest, action: Action, comment: string) {
    return this.call<PurchaseRequest>(
      "POST",
      `/requests/${request.id}/${action}`,
      { version: request.version, comment },
    );
  }
}

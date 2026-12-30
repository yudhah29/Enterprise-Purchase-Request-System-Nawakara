export type Status = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";
export interface Actor {
  id: number;
  name: string;
  email: string;
  role: "EMPLOYEE" | "MANAGER";
  csrf_token: string;
}
export interface Item {
  id?: number;
  name: string;
  quantity: number;
  unit_price_rupiah: number;
  line_total_rupiah?: number;
}
export interface History {
  id: number;
  actor_name: string;
  actor_role: string;
  action: string;
  comment: string;
  occurred_at: string;
}
export interface RequestSummary {
  number: string;
  requester_name: string;
  purpose: string;
  total_rupiah: number;
}
export interface PurchaseRequest extends RequestSummary {
  id: number;
  requester_id: number;
  requester_email: string;
  request_date: string;
  status: Status;
  version: number;
  created_at: string;
  updated_at: string;
  item_count: number;
  items: Item[];
  history: History[];
}
export interface Draft {
  purpose: string;
  request_date: string;
  items: Item[];
  version?: number;
}
export type Action = "submit" | "approve" | "reject";
export const statusLabels: Record<Status, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Menunggu",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
};
export const actionLabels: Record<string, string> = {
  CREATED: "Draft dibuat",
  UPDATED: "Draft diperbarui",
  SUBMITTED: "Diajukan untuk persetujuan",
  APPROVED: "Pengajuan disetujui",
  REJECTED: "Pengajuan ditolak",
};
export const money = (n: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
export const date = (v: string | Date) =>
  new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(v));
export const timestamp = (v: string) =>
  new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(v)) + " WIB";
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("");

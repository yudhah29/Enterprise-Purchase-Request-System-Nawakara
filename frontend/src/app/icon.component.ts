import { Component, Input } from "@angular/core";
@Component({
  selector: "app-icon",
  standalone: true,
  template: `<svg viewBox="0 0 24 24" aria-hidden="true">
    @for (d of paths[name] ?? paths["file"]; track $index) {
      <path [attr.d]="d" />
    }
  </svg>`,
  styles: ":host{display:inline-flex;align-items:center;flex-shrink:0}",
})
export class IconComponent {
  @Input() name = "file";
  paths: Record<string, string[] | undefined> = {
    logo: ["M6 20V4h8a5 5 0 0 1 0 10H6m5-5h4"],
    file: ["M14 3H5v18h14V8zM14 3v5h5M8 12h8m-8 4h6"],
    grid: ["M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"],
    clock: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2"],
    check: ["m5 12 4 4L19 6"],
    shield: ["M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6z", "m8 12 3 3 5-6"],
    plus: ["M12 5v14M5 12h14"],
    arrow: ["M4 12h15m-5-5 5 5-5 5"],
    back: ["M20 12H5m5-5-5 5 5 5"],
    eye: [
      "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z",
      "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
    ],
    search: ["M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0m-1 5.5 5 5"],
    logout: ["M10 4H4v16h6m4-13 5 5-5 5m-6-5h11"],
    building: [
      "M4 21V5h10v16m0-12h6v12M2 21h20M8 9h2m-2 4h2m-2 4h2m7-4h1m-1 4h1",
    ],
    close: ["m6 6 12 12M6 18 18 6"],
    edit: ["m14 5 5 5M4 20l5-1L21 7l-5-5L4 14z"],
    chevron: ["m9 6 6 6-6 6"],
    refresh: [
      "M20 7v5h-5M4 17v-5h5",
      "M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6",
    ],
  };
}

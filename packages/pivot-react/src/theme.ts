// icebergsim palette tokens (VIEWS 6.2): Okabe–Ito accents.
export const theme = {
  control: "#0072B2",
  treatment: "#E69F00",
  accent: "#009E73",
  text: "#1a1a1a",
  muted: "#6b7280",
  gridLine: "#e5e7eb",
  background: "#ffffff",
  totalBackground: "#f3f4f6",
  /** sequential ramp for heatmaps (white -> Okabe–Ito blue) */
  heatRamp: ["#f7fbff", "#c6dbef", "#6baed6", "#2171b5", "#08306b"],
} as const;

export type Theme = typeof theme;

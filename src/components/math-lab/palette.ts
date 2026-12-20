import type { AppearanceMode } from "@/stores/settings";

export interface MathLabPalette {
  background: string;
  gridMinor: string;
  gridMajor: string;
  axis: string;
  text: string;
  mutedText: string;
  point: string;
  pointFill: string;
  dependentPoint: string;
  line: string;
  lineDashed: string;
  circle: string;
  measurement: string;
  selection: string;
  draft: string;
  polygonFill: string;
  polygonStroke: string;
  faceOpacity: number;
  panelRow: string;
  panelRowActive: string;
}

const light: MathLabPalette = {
  background: "#ffffff",
  gridMinor: "#f0f4f8",
  gridMajor: "#d9e2ec",
  axis: "#486581",
  text: "#102a43",
  mutedText: "#7b8fa6",
  point: "#0b2545",
  pointFill: "#d4a24c",
  dependentPoint: "#2c5a80",
  line: "#243b53",
  lineDashed: "#3d77a1",
  circle: "#2c5a80",
  measurement: "#1f4361",
  selection: "#d4a24c",
  draft: "#b8842f",
  polygonFill: "rgba(212, 162, 76, 0.16)",
  polygonStroke: "#946623",
  faceOpacity: 0.38,
  panelRow: "#f5f7fa",
  panelRowActive: "#f5ead0",
};

const dark: MathLabPalette = {
  background: "#17212b",
  gridMinor: "#1f2c39",
  gridMajor: "#2b3c4d",
  axis: "#8295a8",
  text: "#e4ebf2",
  mutedText: "#9fb0c0",
  point: "#e8bd66",
  pointFill: "#e8bd66",
  dependentPoint: "#7fb3d5",
  line: "#c3d1de",
  lineDashed: "#7fb3d5",
  circle: "#7fb3d5",
  measurement: "#b0d9ea",
  selection: "#e8bd66",
  draft: "#e8bd66",
  polygonFill: "rgba(232, 189, 102, 0.2)",
  polygonStroke: "#e8bd66",
  faceOpacity: 0.34,
  panelRow: "#1d2a36",
  panelRowActive: "#382b18",
};

const eyeCare: MathLabPalette = {
  background: "#fbfcf5",
  gridMinor: "#eef1e3",
  gridMajor: "#d8decb",
  axis: "#5a7a8c",
  text: "#17324a",
  mutedText: "#6f8798",
  point: "#17324a",
  pointFill: "#b8842f",
  dependentPoint: "#2c5a80",
  line: "#243b53",
  lineDashed: "#3d77a1",
  circle: "#2c5a80",
  measurement: "#1f4361",
  selection: "#b8842f",
  draft: "#946623",
  polygonFill: "rgba(184, 132, 47, 0.16)",
  polygonStroke: "#946623",
  faceOpacity: 0.38,
  panelRow: "#f0f3e7",
  panelRowActive: "#f5ead0",
};

export function mathLabPalette(mode: AppearanceMode): MathLabPalette {
  if (mode === "dark") return dark;
  if (mode === "eye-care") return eyeCare;
  return light;
}

export function hexWithAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

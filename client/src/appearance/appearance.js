export const defaultAppearance = Object.freeze({
  primary: "#2563eb", accent: "#15803d", background: "#f4f7fb", surface: "#ffffff",
  text: "#172033", muted: "#667085", border: "#dfe5ee", success: "#15803d", danger: "#c81e1e",
  surfaceStyle: "solid", radius: 10, density: "comfortable", motion: "standard",
  fontScale: 1, shadow: "soft", sidebarStyle: "classic", pageWidth: "wide", glow: "none",
});

const rgb = (hex) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)).join(", ");
const shade = (hex, factor = 0.82) => `#${[1, 3, 5].map((index) =>
  Math.max(0, Math.round(Number.parseInt(hex.slice(index, index + 2), 16) * factor)).toString(16).padStart(2, "0")).join("")}`;
const luminance = (hex) => [1, 3, 5].map((index) => {
  const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
  return value <= .03928 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
}).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);

export function applyAppearance(settings) {
  const value = { ...defaultAppearance, ...settings };
  const root = document.documentElement;
  const properties = {
    "--primary": value.primary, "--primary-hover": shade(value.primary), "--accent": value.accent,
    "--surface": value.surface, "--surface-rgb": rgb(value.surface), "--background": value.background,
    "--border": value.border, "--text": value.text, "--muted": value.muted,
    "--success": value.success, "--danger": value.danger, "--focus-ring": `${value.primary}73`,
    "--radius": `${value.radius}px`, "--radius-small": `${Math.max(4, value.radius - 3)}px`,
    "--font-scale": String(value.fontScale),
  };
  for (const [name, property] of Object.entries(properties)) root.style.setProperty(name, property);
  for (const name of ["surface", "density", "motion", "shadow", "sidebar", "pageWidth", "glow"])
    root.dataset[name] = value[name === "sidebar" ? "sidebarStyle" : name];
  root.dataset.tone = luminance(value.background) < .28 ? "dark" : "light";
  root.style.color = value.text;
  root.style.background = value.background;
}

import { Extension } from "@tiptap/core";

export const FONTS = { serif: "Serif", sans: "Sans", mono: "Mono" } as const;
export const FONT_SIZES = [12, 14, 16, 20, 24, 32, 48];
// Mid-tones and see-through highlights stay readable in both the light and dark theme.
export const TEXT_COLORS = { Red: "#d0453a", Orange: "#c06a12", Green: "#3f8f5f", Teal: "#2f8f86", Blue: "#3b7fc4", Purple: "#8a63c9", Grey: "#8a8478" };
export const HIGHLIGHTS = { Yellow: "rgba(240, 190, 40, 0.38)", Green: "rgba(90, 180, 110, 0.34)", Blue: "rgba(80, 150, 230, 0.32)", Pink: "rgba(230, 100, 150, 0.32)" };

const COLOR = /^(#[0-9a-f]{6}|rgba?\([\d\s.,]+\))$/i;

const CHECKS: Record<string, (value: unknown) => boolean> = {
  color: (value) => typeof value === "string" && COLOR.test(value),
  highlight: (value) => typeof value === "string" && COLOR.test(value),
  font: (value) => typeof value === "string" && value in FONTS,
  size: (value) => typeof value === "number" && value >= 8 && value <= 96,
};

/** These values end up in a style attribute, so only known shapes are allowed. */
export const isSafeTextFormat = (attrs: Record<string, unknown>) =>
  Object.entries(CHECKS).every(([name, check]) => attrs[name] == null || check(attrs[name]));

/** Word writes its highlighter colours by name. */
const NAMED: Record<string, string> = {
  red: "rgb(255, 0, 0)", yellow: "rgb(255, 255, 0)", lime: "rgb(0, 255, 0)", green: "rgb(0, 128, 0)", aqua: "rgb(0, 255, 255)",
  cyan: "rgb(0, 255, 255)", blue: "rgb(0, 0, 255)", navy: "rgb(0, 0, 128)", teal: "rgb(0, 128, 128)", purple: "rgb(128, 0, 128)",
  fuchsia: "rgb(255, 0, 255)", magenta: "rgb(255, 0, 255)", maroon: "rgb(128, 0, 0)", olive: "rgb(128, 128, 0)", orange: "rgb(255, 165, 0)",
};

/**
 * Colours from pasted text. Black, white and transparent are dropped because the text
 * would vanish in one of the themes. Solid highlights become see-through for the same reason.
 */
function pastedColor(style: string, kind: "text" | "highlight"): string | null {
  const value = NAMED[style] ?? style;
  const [r, g, b, alpha = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
  const colorless = Math.max(r, g, b) < 60 || Math.min(r, g, b) > 235 || alpha === 0;
  if (!CHECKS.color(value) || colorless) return null;
  return kind === "highlight" && alpha === 1 ? `rgba(${r}, ${g}, ${b}, 0.35)` : value;
}

/**
 * Colour, highlight, font and size on selected text. Fonts and sizes pasted from
 * other apps are ignored, so pasted text matches the document.
 */
export const TextFormat = Extension.create({
  name: "textFormat",
  addGlobalAttributes: () => [
    {
      types: ["textStyle"],
      attributes: {
        color: {
          default: null,
          parseHTML: (element) => pastedColor(element.style.color, "text"),
          renderHTML: ({ color }) => (color ? { style: `color: ${color}` } : {}),
        },
        highlight: {
          default: null,
          parseHTML: (element) => pastedColor(element.style.backgroundColor, "highlight"),
          renderHTML: ({ highlight }) => (highlight ? { style: `background-color: ${highlight}` } : {}),
        },
        font: {
          default: null,
          parseHTML: (element) => (CHECKS.font(element.dataset.font) ? element.dataset.font : null),
          renderHTML: ({ font }) => (font ? { "data-font": font } : {}),
        },
        size: {
          default: null,
          parseHTML: (element) => (CHECKS.size(Number(element.dataset.size)) ? Number(element.dataset.size) : null),
          renderHTML: ({ size }) => (size ? { "data-size": size, style: `font-size: ${size}px` } : {}),
        },
      },
    },
  ],
});

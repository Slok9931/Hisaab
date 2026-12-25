// Turns daisyUI's palettes (MIT, https://daisyui.com) into Hisaab's colours. Run: npm run themes
// Colours that would be hard to read are made lighter or darker until they aren't.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const LIGHT = [
  "cupcake", "bumblebee", "emerald", "garden", "valentine", "caramellatte", "autumn", "retro", "nord", "winter",
];
const DARK = [
  "dark", "dracula", "synthwave", "night", "forest", "aqua", "coffee", "sunset", "halloween", "luxury",
];
const NAMES = { caramellatte: "Caramel Latte", dark: "Midnight" };

const READABLE = 4.6; // WCAG asks for 4.5.

const HISAAB_LIGHT = {
  canvas: "#eef3f1", dots: "rgb(15 76 69 / 0.07)", surface: "#ffffff", bubble: "#ffffff", sunken: "#f3f6f5",
  hover: "rgb(16 32 29 / 0.06)", text: "#11201d", muted: "#5a6b67", line: "#dfe7e4", accent: "#0d6b5e",
  "on-accent": "#ffffff", "accent-soft": "#dff0ec", mine: "#0d6457", "mine-text": "#ffffff", link: "#1763c6",
  "mine-link": "#c2e7ff", danger: "#b3341f", highlight: "#f2a93b", "on-highlight": "#11201d",
  "logo-back": "#0f4c45", "logo-bars": "#f6f4ee", "logo-tick": "#f2a93b",
};
const HISAAB_DARK = {
  ...HISAAB_LIGHT,
  canvas: "#0a1311", dots: "rgb(160 220 206 / 0.05)", surface: "#111c1a", bubble: "#1b2a27", sunken: "#192725",
  hover: "rgb(220 240 235 / 0.08)", text: "#e8efed", muted: "#93a5a0", line: "#20302d", accent: "#52c4b0",
  "on-accent": "#06211c", "accent-soft": "#173832", mine: "#135d52", link: "#86c5ff", danger: "#ff9b87",
};
const SHADOWS = {
  light: {
    "shadow-bubble": "0 1px 2px rgb(16 40 36 / 0.1)",
    "shadow-float": "0 1px 2px rgb(16 40 36 / 0.06), 0 8px 24px rgb(16 40 36 / 0.1)",
  },
  dark: { "shadow-bubble": "none", "shadow-float": "0 8px 28px rgb(0 0 0 / 0.45)" },
};

// Colours are [lightness 0-1, chroma, hue] in OKLCH.

function toLinear([l, c, h]) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}
/** Screens can't show every colour: less colourful ones are tried until one fits. */
function rgb([l, c, h]) {
  for (let chroma = c; ; chroma -= 0.004) {
    const channels = toLinear([l, Math.max(chroma, 0), h]);
    if (chroma <= 0 || channels.every((v) => v > -0.0005 && v < 1.0005)) {
      return channels.map((v) => Math.min(1, Math.max(0, v)))
        .map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));
    }
  }
}
const hex = (channels) => `#${channels.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (a, b, share) => a.map((v, i) => v * share + b[i] * (1 - share));
const luminance = (channels) => {
  const [r, g, b] = channels.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
/** Makes a colour lighter or darker until it can be read on all of these. */
function readable([l, c, h], backgrounds, dark, least = READABLE) {
  for (let now = l; now >= 0 && now <= 1; now += dark ? 0.005 : -0.005) {
    const found = rgb([now, c, h]);
    if (backgrounds.every((back) => contrast(found, back) >= least)) return found;
  }
  return dark ? [255, 255, 255] : [0, 0, 0];
}
const writtenOn = (back, wanted) =>
  [wanted, [255, 255, 255], [16, 18, 24]].filter(Boolean)
    .find((ink) => contrast(ink, back) >= READABLE) ?? (luminance(back) > 0.18 ? [0, 0, 0] : [255, 255, 255]);

function convert(css) {
  const colour = Object.fromEntries(
    [...css.matchAll(/--color-([\w-]+): oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)/g)]
      .map(([, name, l, c, h]) => [name, [l / 100, +c, +h]]),
  );
  const dark = /color-scheme: dark/.test(css);
  const bases = [colour["base-100"], colour["base-200"], colour["base-300"]].sort((a, b) => b[0] - a[0]);
  const surface = rgb(bases[0]);
  const canvas = rgb(dark ? bases[2] : colour["base-200"]);
  const text = readable(colour["base-content"], [surface, canvas], dark, 7);
  const bubble = dark ? mix(text, surface, 0.07) : surface;
  const sunken = dark ? mix(text, surface, 0.05) : mix(canvas, surface, 0.6);
  const papers = [surface, canvas, bubble, sunken];
  // Text in the accent colour is also shown on a tint of itself.
  const soft = mix(rgb(colour.primary), surface, dark ? 0.2 : 0.14);
  const accent = readable(colour.primary, [...papers, soft], dark);
  const onAccent = writtenOn(accent, rgb(colour["primary-content"]));
  const highlight = rgb(colour.secondary);
  const back = rgb(colour.primary);
  const bars = writtenOn(back, rgb(colour["primary-content"]));
  // The tick has to stand out from the logo's back, and not look like its bars.
  const ticks = [colour.secondary, colour.accent, colour.warning, colour.info, colour.error];
  const stands = (t) => contrast(t, back) >= 2.2 && contrast(t, bars) >= 1.4;
  const tick = ticks.map(rgb).find(stands)
    ?? ticks.map((t) => readable(t, [back], luminance(back) < 0.3, 2.4)).find(stands)
    ?? readable(colour.warning, [back], luminance(back) < 0.3, 2.4);
  const see = (channels, share) => `rgb(${channels.join(" ")} / ${share})`;
  return {
    dark,
    tokens: {
      canvas: hex(canvas), dots: see(text, 0.06), surface: hex(surface), bubble: hex(bubble), sunken: hex(sunken),
      hover: see(text, 0.08), text: hex(text),
      muted: hex(readable([colour["base-content"][0] + (dark ? -0.22 : 0.22), colour["base-content"][1], colour["base-content"][2]], papers, dark)),
      line: hex(mix(text, surface, 0.13)), accent: hex(accent), "on-accent": hex(onAccent), "accent-soft": hex(soft),
      mine: hex(accent), "mine-text": hex(onAccent), link: hex(readable(colour.info, [bubble, surface], dark)),
      "mine-link": hex(onAccent), danger: hex(readable(colour.error, papers, dark)), highlight: hex(highlight),
      "on-highlight": hex(writtenOn(highlight, rgb(colour["secondary-content"]))),
      "logo-back": hex(back), "logo-bars": hex(bars), "logo-tick": hex(tick),
    },
  };
}

const block = (selector, dark, tokens, indent = "") => {
  const lines = Object.entries({ ...tokens, ...SHADOWS[dark ? "dark" : "light"] })
    .map(([name, value]) => `${indent}  --${name}: ${value};`);
  return `${indent}${selector} {\n${indent}  color-scheme: ${dark ? "dark" : "light"};\n${lines.join("\n")}\n${indent}}\n`;
};

const here = dirname(fileURLToPath(import.meta.url));
const source = join(dirname(createRequire(import.meta.url).resolve("daisyui/package.json")), "theme");
const themes = [...LIGHT, ...DARK].map((id) => ({ id, ...convert(readFileSync(join(source, `${id}.css`), "utf8")) }));
for (const { id, dark } of themes) if (dark !== DARK.includes(id)) throw new Error(`${id} is in the wrong list`);

const note = "Made by scripts/make-themes.mjs. Change that instead.";
writeFileSync(join(here, "../src/styles/themes.css"), `/* ${note}
   Palettes other than Hisaab's own are from daisyUI, MIT License, Copyright (c) 2020 Pouya Saadeghi. */
${block(':root, [data-theme="hisaab"], [data-theme="hisaab-light"]', false, HISAAB_LIGHT)}
@media (prefers-color-scheme: dark) {
${block(':root:not([data-theme]), [data-theme="hisaab"]', true, HISAAB_DARK, "  ")}}

${[{ id: "hisaab-dark", dark: true, tokens: HISAAB_DARK }, ...themes]
    .map(({ id, dark, tokens }) => block(`[data-theme="${id}"]`, dark, tokens)).join("\n")}`);

// The icons of the installed app. Phones round the corners themselves, and may cut off the edges of a "maskable" one.
const files = join(here, "../public");
const logo = readFileSync(join(files, "logo.svg"), "utf8");
const manifest = JSON.parse(readFileSync(join(files, "manifest.webmanifest"), "utf8"));
const icons = join(files, "icons");
rmSync(icons, { recursive: true, force: true });
mkdirSync(icons);
for (const { id, tokens } of themes) {
  const own = ["back", "bars", "tick"].reduce((svg, part) =>
    svg.replaceAll(HISAAB_LIGHT[`logo-${part}`].toUpperCase(), `{${part}}`), logo)
    .replace(/\{(\w+)\}/g, (_, part) => tokens[`logo-${part}`]);
  const square = own.replace(/ rx="224"/, "");
  const draw = (name, svg, size) => writeFileSync(join(icons, `${id}-${name}.png`),
    new Resvg(svg, { fitTo: { mode: "width", value: size }, background: svg === own ? undefined : tokens["logo-back"] }).render().asPng());
  draw("192", own, 192);
  draw("512", own, 512);
  draw("180", square, 180);
  draw("maskable-512", square.replace(/viewBox="[^"]+"/, 'viewBox="-128 -128 1280 1280"'), 512);
  writeFileSync(join(icons, `${id}.webmanifest`), `${JSON.stringify({
    ...manifest, background_color: tokens["logo-back"], theme_color: tokens["logo-back"],
    icons: manifest.icons.map((icon) => ({ ...icon, src: icon.src.replace("/icon-", `/icons/${id}-`) })),
  }, null, 2)}\n`);
}

const entry = (id) => `  { id: "${id}", name: "${NAMES[id] ?? id[0].toUpperCase() + id.slice(1)}" },`;
writeFileSync(join(here, "../src/themeList.ts"), `// ${note}
export interface Theme {
  id: string;
  name: string;
}

export const LIGHT_THEMES: Theme[] = [\n${LIGHT.map(entry).join("\n")}\n];

export const DARK_THEMES: Theme[] = [\n${DARK.map(entry).join("\n")}\n];
`);

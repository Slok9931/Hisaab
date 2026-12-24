// Made by scripts/make-themes.mjs. Change that instead.
export interface Theme {
  id: string;
  name: string;
}

export const LIGHT_THEMES: Theme[] = [
  { id: "cupcake", name: "Cupcake" },
  { id: "bumblebee", name: "Bumblebee" },
  { id: "emerald", name: "Emerald" },
  { id: "garden", name: "Garden" },
  { id: "valentine", name: "Valentine" },
  { id: "caramellatte", name: "Caramel Latte" },
  { id: "autumn", name: "Autumn" },
  { id: "retro", name: "Retro" },
  { id: "nord", name: "Nord" },
  { id: "winter", name: "Winter" },
];

export const DARK_THEMES: Theme[] = [
  { id: "dark", name: "Midnight" },
  { id: "dracula", name: "Dracula" },
  { id: "synthwave", name: "Synthwave" },
  { id: "night", name: "Night" },
  { id: "forest", name: "Forest" },
  { id: "aqua", name: "Aqua" },
  { id: "coffee", name: "Coffee" },
  { id: "sunset", name: "Sunset" },
  { id: "halloween", name: "Halloween" },
  { id: "luxury", name: "Luxury" },
];

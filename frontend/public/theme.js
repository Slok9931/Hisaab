// Runs before the page is drawn, so that it doesn't flash in other colours. See src/theme.ts.
try {
  const shown = localStorage.getItem("hisaab:theme-shown");
  if (shown) document.documentElement.dataset.theme = shown;
} catch { /* Storage is blocked. The usual colours are fine. */ }

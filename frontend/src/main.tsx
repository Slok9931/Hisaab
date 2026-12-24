import "@fontsource-variable/inter";
import "@fontsource-variable/sora";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ConfirmProvider } from "./components/ui/Confirm";
import { followKeyboard } from "./device";
import { prepareSounds } from "./sounds";
import { followTheme } from "./theme";
import "./styles/themes.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/chat.css";
import "./styles/connect.css";
import "./styles/ui.css";
import "./styles/tasks.css";
import "./styles/expenses.css";
import "./styles/jobs.css";
import "./styles/news.css";
import "./styles/settings.css";

followKeyboard();
prepareSounds();
followTheme();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConfirmProvider><App /></ConfirmProvider>
  </StrictMode>,
);

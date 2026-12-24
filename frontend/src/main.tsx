import "@fontsource-variable/inter";
import "@fontsource-variable/sora";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { followKeyboard } from "./device";
import { prepareSounds } from "./sounds";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/chat.css";
import "./styles/connect.css";
import "./styles/tasks.css";

followKeyboard();
prepareSounds();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

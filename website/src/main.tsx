import React from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const rootEl = document.getElementById("root")!;
const app = (
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if (
  rootEl.innerHTML.trim().length > 0 &&
  !rootEl.innerHTML.includes("<!--app-html-->")
) {
  hydrateRoot(rootEl, app);
} else {
  createRoot(rootEl).render(app);
}

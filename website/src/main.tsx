import React from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App";
import type { Lang } from "./content";
import "./index.css";

const rootEl = document.getElementById("root")!;
const pathname = window.location.pathname;
const initialLang: Lang =
  document.documentElement.lang === "vi" ||
  pathname === "/vi" ||
  pathname.startsWith("/vi/")
    ? "vi"
    : "en";

const app = (
  <React.StrictMode>
    <App initialLang={initialLang} />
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

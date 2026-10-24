import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/archivo/400.css";
import "@fontsource/archivo/500.css";
import "@fontsource/archivo/600.css";
import "@fontsource/archivo/700.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import App from "./App";
// Deterministic cascade: foundation -> legacy features -> performance -> theme -> repair.
import "./styles.css";
import "./overhaul.css";
import "./smoothness.css";
import "./auralisMaterial.css";
import "./auralisPolish.css";
import "./downloadExperience.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

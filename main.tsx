import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
window.addEventListener("error", (event) =>
  (window as any).aero?.uiError(event.lineno, event.colno),
);
window.addEventListener("unhandledrejection", () =>
  (window as any).aero?.uiError(0, 0),
);
createRoot(document.getElementById("root")!).render(<App />);

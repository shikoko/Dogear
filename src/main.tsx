import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Notebook } from "./Notebook";
import "./styles/theme.css";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Notebook />
    </StrictMode>,
  );
}

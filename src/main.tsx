import "@fontsource-variable/instrument-sans";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { NoteBox } from "./NoteBox";
import { Notebook } from "./Notebook";
import "./styles/theme.css";

// Both of Dogear's windows open this page.
const name = getCurrentWindow().label;
document.body.classList.add(`window-${name}`);

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<StrictMode>{name === "note" ? <NoteBox /> : <Notebook />}</StrictMode>);
}

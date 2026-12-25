import "@fontsource-variable/google-sans";
import "@fontsource-variable/jetbrains-mono";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { NoteBox } from "./NoteBox";
import { Notebook } from "./Notebook";
import { Strip } from "./Strip";
import "./styles/theme.css";
import "./styles/dots.css";
import "./styles/pixels.css";

// All of Dogear's windows open this page.
const name = getCurrentWindow().label;
document.body.classList.add(`window-${name}`);

const root = document.getElementById("root");
if (root) {
  const page = name === "note" ? <NoteBox /> : name === "strip" ? <Strip /> : <Notebook />;
  createRoot(root).render(<StrictMode>{page}</StrictMode>);
}

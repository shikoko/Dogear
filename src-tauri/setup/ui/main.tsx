import "@fontsource-variable/google-sans";
import "@fontsource-variable/jetbrains-mono";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Setup } from "./Setup";
import "../../../src/styles/theme.css";
import "../../../src/styles/dots.css";
import "./setup.css";

// Right-clicking shows nothing: it's a setup, not a web page.
window.addEventListener("contextmenu", (event) => event.preventDefault());

const root = document.getElementById("root");
if (root) createRoot(root).render(<StrictMode><Setup /></StrictMode>);

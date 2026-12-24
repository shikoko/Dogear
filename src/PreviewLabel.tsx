import { PreviewDots } from "./dots";
import "./styles/preview-label.css";

/** Claude showed the fix in a preview: it can look different in the app itself. */
export const PreviewLabel = () => (
  <span className="preview" title="Claude's preview, not the running app">
    <PreviewDots /> <span className="caps">Preview</span>
  </span>
);

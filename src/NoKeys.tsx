import { useEffect, useState } from "react";
import "./styles/no-keys.css";

/** The box gets the keyboard a moment after it shows, and closes a moment after it's gone. In milliseconds. */
const PATIENCE = 250;

/** Whether what you press comes to this window. */
function useKeyboard(): boolean {
  const [ours, setOurs] = useState(true);

  useEffect(() => {
    let timer = 0;
    function look() {
      clearTimeout(timer);
      if (document.hasFocus()) setOurs(true);
      else timer = window.setTimeout(() => setOurs(document.hasFocus()), PATIENCE);
    }
    look();
    window.addEventListener("focus", look);
    window.addEventListener("blur", look);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", look);
      window.removeEventListener("blur", look);
    };
  }, []);

  return ours;
}

/** The box stays over the app when you click there, and its keys do nothing then. This says so, and how to get them back.
 *  While it's there, the keys are dimmed. */
export function NoKeys({ shortcut }: { shortcut: string }) {
  if (useKeyboard()) return null;
  return <span className="no-keys">{shortcut ? <kbd>{shortcut}</kbd> : "Click here"} to use the keys</span>;
}

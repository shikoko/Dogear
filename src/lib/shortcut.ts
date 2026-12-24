type Keys = Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

const MODIFIER = /^(Control|Alt|Shift|Meta)(Left|Right)$/;
const FUNCTION_KEY = /^F([1-9]|1\d|2[0-4])$/;
/** Other keys the app can listen for, by the name both sides use. */
const NAMED = /^(Insert|Delete|Home|End|PageUp|PageDown|Arrow(Up|Down|Left|Right)|Space|Pause|Numpad\d)$/;

/**
 * The shortcut being pressed, written like "Ctrl+Shift+A": null while only Ctrl, Alt or Shift
 * is down, or for a key that would get in the way of typing or can't be one.
 */
export function shortcutFrom(keys: Keys): string | null {
  if (MODIFIER.test(keys.code)) return null;
  const key = keys.code.replace(/^Key(?=[A-Z]$)|^Digit(?=\d$)/, "");
  const functionKey = FUNCTION_KEY.test(key);
  if (!functionKey && !/^[A-Z0-9]$/.test(key) && !NAMED.test(key)) return null;
  // Shift and a letter is just a capital letter.
  if (!functionKey && !keys.ctrlKey && !keys.altKey && !keys.metaKey) return null;
  const held = [keys.ctrlKey && "Ctrl", keys.altKey && "Alt", keys.shiftKey && "Shift", keys.metaKey && "Super"];
  return [...held.filter(Boolean), key].join("+");
}

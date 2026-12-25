/** Types words where the caret is, with a space wherever they'd stick to what's there. */
export function typeIn(field: HTMLTextAreaElement, words: string) {
  const { value, selectionStart, selectionEnd } = field;
  const before = /\S$/.test(value.slice(0, selectionStart)) ? " " : "";
  const after = /^[^\s.,;:!?)]/.test(value.slice(selectionEnd)) ? " " : "";
  const all = before + words + after;
  field.focus();
  // Old, but the only way that Ctrl+Z can take back.
  if (!document.execCommand?.("insertText", false, all)) field.setRangeText(all, selectionStart, selectionEnd, "end");
}

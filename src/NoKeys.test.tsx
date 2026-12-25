import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NoKeys } from "./NoKeys";

const hasFocus = vi.spyOn(document, "hasFocus");

beforeEach(() => {
  vi.useFakeTimers();
  hasFocus.mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The keyboard goes to another window, or comes back. */
function keyboard(ours: boolean) {
  hasFocus.mockReturnValue(ours);
  act(() => void window.dispatchEvent(new Event(ours ? "focus" : "blur")));
}
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

it("says how to get the keyboard back while another window has it", () => {
  const { container } = render(<NoKeys shortcut="Alt+A" />);
  wait(1000);
  expect(container.textContent).toBe("");
  keyboard(false);
  wait(300);
  expect(container.textContent).toBe("Alt+A to use the keys");
  keyboard(true);
  expect(container.textContent).toBe("");
});

it("says nothing while the box opens, or if the keyboard comes straight back", () => {
  hasFocus.mockReturnValue(false);
  const { container } = render(<NoKeys shortcut="Alt+A" />);
  wait(100);
  expect(container.textContent).toBe("");
  keyboard(true);
  keyboard(false);
  wait(100);
  keyboard(true);
  wait(1000);
  expect(container.textContent).toBe("");
});

it("says so if the box never got the keyboard", () => {
  hasFocus.mockReturnValue(false);
  const { container } = render(<NoKeys shortcut="Alt+A" />);
  wait(300);
  expect(container.textContent).toBe("Alt+A to use the keys");
});

it("asks for a click if no shortcut brings it back", () => {
  hasFocus.mockReturnValue(false);
  const { container } = render(<NoKeys shortcut="" />);
  wait(300);
  expect(container.textContent).toBe("Click here to use the keys");
});

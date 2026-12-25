import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Speaking } from "./speechApi";
import { Talking } from "./Talking";

const speech = vi.hoisted(() => ({
  speaking: vi.fn(),
  turnOnSpeaking: vi.fn(),
  turnOffSpeaking: vi.fn(),
  setSpokenNames: vi.fn(),
  onSpeaking: vi.fn(),
}));
vi.mock("./speechApi", () => speech);

const OFF: Speaking = { stage: "off", supported: true, percent: 0, size: 472_618_597, microphone: "", problem: "" };
/** Dogear says that something changed. */
let changed = () => {};

beforeEach(() => {
  for (const command of Object.values(speech)) command.mockReset().mockResolvedValue(undefined);
  speech.onSpeaking.mockImplementation(async (then: () => void) => {
    changed = then;
    return () => {};
  });
});
afterEach(cleanup);

async function show(now: Partial<Speaking>) {
  speech.speaking.mockResolvedValue({ ...OFF, ...now });
  if (screen.queryByText("Talking")) return act(async () => changed());
  render(<Talking names={["Biscuit", "Old Mill"]} change={async (asked) => asked.then(() => true)} />);
  await screen.findByText("Talking");
}
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

it("downloads what it needs once you turn it on", async () => {
  await show({});
  expect(screen.getByText("It downloads 473 MB, once.")).toBeTruthy();
  await press("Turn it on");
  expect(speech.turnOnSpeaking).toHaveBeenCalledOnce();
  await show({ stage: "downloading", percent: 99 });
  expect(screen.getByText("99%")).toBeTruthy();
  // Nearly there is good here.
  expect(document.querySelector('.room [fill="var(--danger)"]')).toBeNull();
  await press("Stop");
  expect(speech.turnOffSpeaking).toHaveBeenCalledOnce();
  await show({ problem: "There's no internet." });
  expect(screen.getByRole("alert").textContent).toBe("There's no internet.");
});

it("takes the names it should know, and can be turned off", async () => {
  await show({ stage: "on", microphone: "Headset" });
  expect(document.querySelector(".state")?.textContent).toBe("OnHeadset");
  const field = screen.getByLabelText<HTMLInputElement>("Names it should know");
  expect(field.value).toBe("Biscuit, Old Mill");
  await userEvent.click(field);
  await userEvent.tab();
  expect(speech.setSpokenNames).not.toHaveBeenCalled();
  await userEvent.type(field, ", Marrowick{Enter}");
  expect(speech.setSpokenNames).toHaveBeenCalledWith("Biscuit, Old Mill, Marrowick");
  speech.turnOffSpeaking.mockRejectedValue("It's still being used.");
  await press("Turn it off");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("It's still being used."));
});

it("can't be turned on in a Dogear without the program that listens", async () => {
  await show({ supported: false });
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText("This copy of Dogear was built without it.")).toBeTruthy();
});

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddPlan } from "./AddPlan";
import { plan } from "./testPlan";

const api = vi.hoisted(() => ({ addPlan: vi.fn(), planGuide: vi.fn() }));
vi.mock("./planApi", () => api);

const onAdded = vi.fn();
const change = (asked: Promise<void>) => asked.then(() => true, () => false);
const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  api.addPlan.mockReset().mockResolvedValue(plan({ project: "Garden" }));
  api.planGuide.mockReset().mockResolvedValue("C:\\guide.md");
  onAdded.mockReset();
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

function open(projects: string[]) {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<AddPlan projects={projects} current={null} change={change} onAdded={onAdded} />);
  return user;
}

describe("adding a plan", () => {
  it("adds what you paste to the project you choose, and shows it", async () => {
    const user = open(["Garden", "Lantern"]);
    await user.selectOptions(screen.getByLabelText("Project"), "Lantern");
    await user.type(screen.getByLabelText("The plan"), "1. Walk in the rain{Control>}{Enter}{/Control}");
    expect(api.addPlan).toHaveBeenCalledWith("Lantern", "1. Walk in the rain");
    expect(onAdded).toHaveBeenCalledWith(expect.objectContaining({ project: "Garden" }));
  });

  it("keeps what you pasted if it can't be added", async () => {
    api.addPlan.mockRejectedValue("There's nothing to test in it.");
    const user = open(["Garden"]);
    await user.type(screen.getByLabelText("The plan"), "Hello");
    await user.click(screen.getByRole("button", { name: /^Add the plan/ }));
    expect(onAdded).not.toHaveBeenCalled();
    expect(screen.getByLabelText<HTMLTextAreaElement>("The plan").value).toBe("Hello");
  });

  it("asks for a project's name if there's none yet", async () => {
    const user = open([]);
    await user.type(screen.getByLabelText("The plan"), "1. Walk");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /^Add the plan/ }).disabled).toBe(true);
    await user.type(screen.getByLabelText("Project"), "Garden");
    await user.click(screen.getByRole("button", { name: /^Add the plan/ }));
    expect(api.addPlan).toHaveBeenCalledWith("Garden", "1. Walk");
  });

  it("copies how your agent can add them by itself", async () => {
    const user = open(["Garden"]);
    await user.click(screen.getByRole("button", { name: "Copy how for Claude" }));
    expect(writeText.mock.calls[0]?.[0]).toContain("C:\\guide.md");
    expect(await screen.findByText("Copied. Paste it to Claude.")).toBeTruthy();
  });
});

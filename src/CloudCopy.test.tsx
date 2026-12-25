import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CloudCopy } from "./CloudCopy";
import type * as api from "./cloudApi";
import { useCloudCopy } from "./useCloudCopy";

const cloud = vi.hoisted(() => ({
  cloudCopy: vi.fn(),
  openCloudflare: vi.fn(),
  setUpCloudCopy: vi.fn(),
  turnOffCloudCopy: vi.fn(),
  copyProject: vi.fn(),
  cloudCopyAddress: vi.fn(),
  cloudCopyCode: vi.fn(),
  openConnectors: vi.fn(),
  onCloudCopy: vi.fn(),
}));
vi.mock("./cloudApi", () => cloud);
vi.mock("./api", () => ({ onChanged: async () => () => {} }));
const copyText = vi.hoisted(() => vi.fn());
vi.mock("./lib/clipboard", () => ({ copyText }));

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const OFF: api.CloudCopy = {
  stage: "off",
  supported: true,
  step: "",
  projects: [
    { project: "LanternTown", on: false, notes: 4, size: 86_000_000 },
    { project: "Paintbox", on: false, notes: 1, size: 900 },
  ],
  used: 0,
  most: 0,
  waiting: 0,
  left: 0,
  copied: null,
  asked: null,
  offline: false,
  problem: "",
};
const ON: api.CloudCopy = {
  ...OFF,
  stage: "on",
  projects: [{ ...OFF.projects[0], on: true }, OFF.projects[1]],
  used: 86_000_000,
  most: 9_000_000_000,
  copied: minutesAgo(2),
};
/** Dogear says that something changed. */
let changed = () => {};

beforeEach(() => {
  for (const command of [...Object.values(cloud), copyText]) command.mockReset().mockResolvedValue(undefined);
  cloud.onCloudCopy.mockImplementation(async (then: () => void) => {
    changed = then;
    return () => {};
  });
});
afterEach(cleanup);

const Page = () => <CloudCopy {...useCloudCopy()} names={{ LanternTown: "Lantern Town" }} />;
const shown = () => document.querySelector(".cards");

async function show(now: Partial<api.CloudCopy>) {
  cloud.cloudCopy.mockResolvedValue({ ...ON, ...now });
  if (shown()) return act(async () => changed());
  render(<Page />);
  await waitFor(() => expect(shown()).toBeTruthy());
}
const press = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

describe("the cloud copy", () => {
  it("is set up with a key from Cloudflare", async () => {
    await show(OFF);
    expect(screen.getByText("Not set up")).toBeTruthy();
    await press("Set it up");
    await press("Open Cloudflare");
    expect(cloud.openCloudflare).toHaveBeenCalledOnce();
    expect(button("Set up").disabled).toBe(true);
    await userEvent.type(screen.getByLabelText("The key from Cloudflare"), "a-key{Enter}");
    expect(cloud.setUpCloudCopy).toHaveBeenCalledWith("a-key");
    await show({ ...OFF, stage: "settingUp", step: "Making the storage" });
    expect(screen.getByText("Making the storage…")).toBeTruthy();
    expect(button("Setting up").disabled).toBe(true);
    // What you pasted is still there to look at.
    await show({ ...OFF, problem: "Cloudflare doesn't take this key." });
    expect(screen.getByRole("alert").textContent).toBe("Cloudflare doesn't take this key.");
    expect(button("Set up").disabled).toBe(false);
    await show({ projects: OFF.projects, copied: null });
    expect(screen.getByText("Nothing is copied yet")).toBeTruthy();
    // Turned off again, it starts from the beginning.
    await show(OFF);
    expect(screen.getByText("Not set up")).toBeTruthy();
  });

  it("can't be set up in a Dogear without the server", async () => {
    await show({ ...OFF, supported: false });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("This copy of Dogear was built without it.")).toBeTruthy();
  });

  it("copies only the projects you turn on", async () => {
    await show({});
    expect(screen.getByText("Copied 2 minutes ago")).toBeTruthy();
    expect(screen.getByText("4 open notes, 86 MB")).toBeTruthy();
    expect(screen.getByText("Not copied")).toBeTruthy();
    expect(screen.getByText("0.1 of 9 GB")).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: /Lantern Town/ }).checked).toBe(true);
    await userEvent.click(screen.getByRole("checkbox", { name: /Paintbox/ }));
    expect(cloud.copyProject).toHaveBeenCalledWith("Paintbox", true);
  });

  it("says how it's going", async () => {
    await show({ left: 3 });
    expect(screen.getByText("3 notes left")).toBeTruthy();
    await show({ waiting: 1, used: 8_990_000_000 });
    expect(screen.getByText("1 note is waiting for room")).toBeTruthy();
    expect(screen.getByText("9 of 9 GB")).toBeTruthy();
    await show({ offline: true, copied: minutesAgo(5) });
    expect(screen.getByText("Last copied 5 minutes ago")).toBeTruthy();
    expect(screen.getByText(/tries again every minute/)).toBeTruthy();
    await show({ offline: true, copied: null });
    expect(screen.getByText(/A new server can take a few minutes/)).toBeTruthy();
    await show({ problem: "Cloudflare said no" });
    expect(screen.getByRole("alert").textContent).toBe("Cloudflare said no");
  });

  it("gives the address and the code for Claude, and says once it's connected", async () => {
    cloud.cloudCopyAddress.mockResolvedValue("https://there/mcp");
    cloud.cloudCopyCode.mockRejectedValueOnce("It isn't there").mockResolvedValue("ABCD-EFGH");
    await show({});
    await press("Copy the address");
    expect(copyText).toHaveBeenLastCalledWith("https://there/mcp");
    await press("Open Claude");
    expect(cloud.openConnectors).toHaveBeenCalledOnce();
    await press("Copy the code");
    expect((await screen.findByRole("alert")).textContent).toBe("It isn't there");
    await press("Copy the code");
    expect(copyText).toHaveBeenLastCalledWith("ABCD-EFGH");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
    await show({ asked: { by: "Claude", at: minutesAgo(5) } });
    expect(screen.getByText("Last used 5 minutes ago")).toBeTruthy();
    expect(screen.queryByText("Open Claude")).toBeNull();
  });

  it("asks before it deletes the copy", async () => {
    await show({});
    await press("Turn off and delete the copy");
    await press("Keep it");
    expect(cloud.turnOffCloudCopy).not.toHaveBeenCalled();
    await press("Turn off and delete the copy");
    await press("Delete the copy");
    expect(cloud.turnOffCloudCopy).toHaveBeenCalledOnce();
    await show({ stage: "deleting" });
    expect(button("Deleting the copy").disabled).toBe(true);
    await show({ ...OFF, problem: "An empty server is left" });
    expect(screen.getByRole("alert").textContent).toBe("An empty server is left");
    expect(button("Set it up")).toBeTruthy();
  });
});

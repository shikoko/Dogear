import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Connection } from "./api";
import { Connect } from "./Connect";
import { useConnection } from "./useConnection";

const api = vi.hoisted(() => ({
  connection: vi.fn(),
  connectClaude: vi.fn(),
  disconnectClaude: vi.fn(),
  onChanged: vi.fn(),
}));
vi.mock("./api", () => api);
const copyText = vi.hoisted(() => vi.fn());
vi.mock("./lib/clipboard", () => ({ copyText }));

const OFF: Connection = {
  claude: "off",
  other: "",
  claudeUsed: "",
  another: null,
  settings: "for other tools",
  message: "for Claude",
};
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

beforeEach(() => {
  for (const command of [...Object.values(api), copyText]) command.mockReset().mockResolvedValue(undefined);
  api.connection.mockResolvedValue(OFF);
  api.onChanged.mockResolvedValue(() => {});
});
afterEach(cleanup);

const YourAI = () => <Connect {...useConnection()} />;
const press = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));

describe("your AI", () => {
  it("connects Claude Code, and then says how to use it", async () => {
    render(<YourAI />);
    expect(await screen.findByText("Not connected")).toBeTruthy();
    api.connection.mockResolvedValue({ ...OFF, claude: "on" });
    await press("Connect Claude Code");
    expect(api.connectClaude).toHaveBeenCalledOnce();
    expect(await screen.findByText("Not used yet")).toBeTruthy();
    expect(screen.getByText(/Start a new session/)).toBeTruthy();
  });

  it("says it isn't connected, and why, when it didn't work", async () => {
    api.connectClaude.mockRejectedValue("Claude Code couldn't do it: no such command");
    render(<YourAI />);
    await press("Connect Claude Code");
    expect((await screen.findByRole("alert")).textContent).toContain("no such command");
    expect(screen.getByText("Not connected")).toBeTruthy();
  });

  it("shows when Claude last used it, and disconnects", async () => {
    api.connection.mockResolvedValue({ ...OFF, claude: "on", claudeUsed: minutesAgo(5) });
    render(<YourAI />);
    expect(await screen.findByText("Last used 5 minutes ago")).toBeTruthy();
    await press("Disconnect");
    expect(api.disconnectClaude).toHaveBeenCalledOnce();
  });

  it("says when Claude uses another copy of Dogear, and offers this one", async () => {
    api.connection.mockResolvedValue({ ...OFF, claude: "other", other: "D:\\old\\dogear.exe" });
    render(<YourAI />);
    expect(await screen.findByText("D:\\old\\dogear.exe")).toBeTruthy();
    await press("Use this copy");
    expect(api.connectClaude).toHaveBeenCalledOnce();
  });

  it("gives you a message for Claude when it can't find it", async () => {
    api.connection.mockResolvedValue({ ...OFF, claude: "missing" });
    render(<YourAI />);
    await press("Copy for Claude");
    expect(copyText).toHaveBeenCalledWith("for Claude");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("has the settings for other AI tools, and says which used it last", async () => {
    api.connection.mockResolvedValue({ ...OFF, another: { name: "Some AI", at: minutesAgo(1) } });
    render(<YourAI />);
    expect(await screen.findByText(/Some AI last used it 1 minute ago/)).toBeTruthy();
    await press("Copy the settings");
    expect(copyText).toHaveBeenCalledWith("for other tools");
  });

  it("looks again when you come back to the window", async () => {
    render(<YourAI />);
    await screen.findByText("Not connected");
    api.connection.mockResolvedValue({ ...OFF, claude: "on" });
    window.dispatchEvent(new Event("focus"));
    expect(await screen.findByText("Connected")).toBeTruthy();
  });
});

import { type ReactNode, useCallback, useEffect, useState } from "react";
import * as api from "./api";
import { CopyDots, StatusDots } from "./dots";
import { copyText } from "./lib/clipboard";
import { ago } from "./lib/notes";
import "./styles/pixel-button.css";
import "./styles/connect.css";

/** Lets an AI use Dogear by itself: Claude Code with one button, and any other with what you copy. */
export function Connect() {
  const [now, setNow] = useState<api.Connection | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState<"settings" | "message" | null>(null);

  const load = useCallback(() => api.connection().then(setNow, (reason: unknown) => setProblem(String(reason))), []);
  useEffect(() => {
    void load();
    // You may just have connected it in Claude Code, or used it there.
    const again = () => void load();
    window.addEventListener("focus", again);
    const listening = api.onChanged(again);
    return () => {
      window.removeEventListener("focus", again);
      void listening.then((stop) => stop());
    };
  }, [load]);

  async function ask(asked: () => Promise<void>) {
    setBusy(true);
    setProblem("");
    await asked().catch((reason: unknown) => setProblem(String(reason)));
    await load();
    setBusy(false);
  }

  function copy(what: "settings" | "message") {
    if (!now) return;
    setProblem("");
    copyText(now[what]).then(
      () => setCopied(what),
      (reason: unknown) => setProblem(String(reason)),
    );
  }

  if (!now) return problem ? <p role="alert">{problem}</p> : null;
  const connect = () => void ask(api.connectClaude);
  const disconnect = (
    <Button disabled={busy} onClick={() => void ask(api.disconnectClaude)}>
      Disconnect
    </Button>
  );
  return (
    <>
      <h2>Your AI</h2>
      <div className="cards">
        <div className="choice connect wide">
          <span>Claude Code</span>
          {now.claude === "on" && (
            <>
              <State on note={now.claudeUsed ? `Last used ${ago(now.claudeUsed)}` : "Not used yet"}>
                Connected
              </State>
              {now.claudeUsed ? (
                <p>
                  Say <q>check Dogear</q> in Claude Code. Claude reads your new notes, and shows you each fix when
                  it&apos;s ready to check.
                </p>
              ) : (
                <p>
                  Start a new session in Claude Code, and say <q>check Dogear</q>.
                </p>
              )}
              {disconnect}
            </>
          )}
          {now.claude === "off" && (
            <>
              <State>{busy ? "Connecting…" : "Not connected"}</State>
              <p>
                Connect it once, then say <q>check Dogear</q> in Claude Code. Claude reads your new notes, and shows you
                each fix when it&apos;s ready to check.
              </p>
              <Button accent disabled={busy} onClick={connect}>
                Connect Claude Code
              </Button>
            </>
          )}
          {now.claude === "other" && (
            <>
              <State>Connected to another copy of Dogear</State>
              <p className="path">{now.other}</p>
              <div className="both">
                <Button accent disabled={busy} onClick={connect}>
                  Use this copy
                </Button>
                {disconnect}
              </div>
            </>
          )}
          {now.claude === "missing" && (
            <>
              <State>Claude Code wasn&apos;t found on this PC</State>
              <p>If you do have it, copy this message and paste it to Claude. It connects itself.</p>
              <Button copies onClick={() => copy("message")}>
                {copied === "message" ? "Copied" : "Copy for Claude"}
              </Button>
            </>
          )}
          {problem && (
            <p className="wrong" role="alert">
              {problem}
            </p>
          )}
        </div>
        <div className="choice connect">
          <span>Other AI tools</span>
          <p>
            Any AI tool that takes MCP servers can use Dogear. Copy this into its settings.
            {now.another && ` ${now.another.name || "One"} last used it ${ago(now.another.at)}.`}
          </p>
          <Button copies onClick={() => copy("settings")}>
            {copied === "settings" ? "Copied" : "Copy the settings"}
          </Button>
        </div>
        <p className="about-ai">
          Dogear only answers on this PC, also while it&apos;s closed. It costs nothing extra: your AI reads the notes on
          the plan you already have. Only you can mark a note as fixed.
        </p>
      </div>
    </>
  );
}

function State({ on = false, note, children }: { on?: boolean; note?: string; children: ReactNode }) {
  return (
    <p className="state" aria-live="polite">
      {on && <StatusDots status="fixed" />}
      <b>{children}</b>
      {note && <span>{note}</span>}
    </p>
  );
}

interface ButtonProps {
  accent?: boolean;
  /** It has the picture for copying. */
  copies?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function Button({ accent = false, copies = false, children, ...rest }: ButtonProps) {
  return (
    <button type="button" className={accent ? "pixel accent" : "pixel"} {...rest}>
      {copies && <CopyDots />}
      <span className="caps">{children}</span>
    </button>
  );
}

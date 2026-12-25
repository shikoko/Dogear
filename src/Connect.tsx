import { useState } from "react";
import * as api from "./api";
import { copyText } from "./lib/clipboard";
import { ago } from "./lib/notes";
import { PixelButton, StateLine } from "./PixelButton";
import type { useConnection } from "./useConnection";
import "./styles/connect.css";

/** Lets an AI use Dogear by itself: Claude Code with one button, and any other with what you copy. */
export function Connect({ now, busy, problem: failed, ask }: ReturnType<typeof useConnection>) {
  const [uncopied, setUncopied] = useState("");
  const [copied, setCopied] = useState<"settings" | "message" | null>(null);
  const problem = failed || uncopied;

  function copy(what: "settings" | "message") {
    if (!now) return;
    setUncopied("");
    copyText(now[what]).then(
      () => setCopied(what),
      (reason: unknown) => setUncopied(String(reason)),
    );
  }

  if (!now) return problem ? <p role="alert">{problem}</p> : null;
  const connect = () => void ask(api.connectClaude);
  const disconnect = (
    <PixelButton disabled={busy} onClick={() => void ask(api.disconnectClaude)}>
      Disconnect
    </PixelButton>
  );
  return (
    <div className="cards">
      <div className="choice connect wide">
        <span>Claude Code</span>
        {now.claude === "on" && (
          <>
            <StateLine on note={now.claudeUsed ? `Last used ${ago(now.claudeUsed)}` : "Not used yet"}>
              Connected
            </StateLine>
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
            <StateLine>{busy ? "Connecting…" : "Not connected"}</StateLine>
            <p>
              Connect it once, then say <q>check Dogear</q> in Claude Code. Claude reads your new notes, and shows you
              each fix when it&apos;s ready to check.
            </p>
            <PixelButton accent disabled={busy} onClick={connect}>
              Connect Claude Code
            </PixelButton>
          </>
        )}
        {now.claude === "other" && (
          <>
            <StateLine>Connected to another copy of Dogear</StateLine>
            <p className="path">{now.other}</p>
            <div className="both">
              <PixelButton accent disabled={busy} onClick={connect}>
                Use this copy
              </PixelButton>
              {disconnect}
            </div>
          </>
        )}
        {now.claude === "missing" && (
          <>
            <StateLine>Claude Code wasn&apos;t found on this PC</StateLine>
            <p>If you do have it, copy this message and paste it to Claude. It connects itself.</p>
            <PixelButton copies onClick={() => copy("message")}>
              {copied === "message" ? "Copied" : "Copy for Claude"}
            </PixelButton>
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
        <PixelButton copies onClick={() => copy("settings")}>
          {copied === "settings" ? "Copied" : "Copy the settings"}
        </PixelButton>
      </div>
      <p className="about-ai">
        This works on this PC, also while Dogear is closed. It costs nothing extra: your AI reads the notes on the plan
        you already have. Only you can mark a note as fixed.
      </p>
    </div>
  );
}

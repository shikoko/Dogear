import { useState } from "react";
import { CloudOn } from "./CloudOn";
import { CloudSetUp } from "./CloudSetUp";
import { PixelButton, StateLine } from "./PixelButton";
import type { useCloudCopy } from "./useCloudCopy";
import "./styles/cloud.css";

interface Props extends ReturnType<typeof useCloudCopy> {
  /** What you call the projects, by their folders' names. */
  names: Record<string, string>;
}

/** A copy of the notes in your own Cloudflare account, for an AI that can't reach this PC. */
export function CloudCopy({ now, problem, ask, names }: Props) {
  const [starting, setStarting] = useState(false);
  // Once it's turned off again, it's as it was at first.
  if (starting && now?.stage === "on") setStarting(false);

  if (!now) return problem ? <p role="alert">{problem}</p> : null;
  const wrong = problem || now.problem;
  const isOn = now.stage === "on" || now.stage === "deleting";
  return (
    <div className="cards">
      {isOn && <CloudOn now={now} names={names} problem={wrong} ask={ask} />}
      {!isOn && (starting || now.stage === "settingUp") && <CloudSetUp now={now} problem={wrong} ask={ask} />}
      {!isOn && !starting && now.stage === "off" && (
        <>
          <div className="choice cloud wide">
            <span>Read your notes from anywhere</span>
            <StateLine>Not set up</StateLine>
            <p>
              Your AI can then read your notes and answer them in the cloud and on your phone, also while this PC is
              off. Dogear keeps a private copy in your own Cloudflare account, which is free up to 10 GB.
            </p>
            {wrong && (
              <p className="wrong" role="alert">
                {wrong}
              </p>
            )}
            {now.supported ? (
              <PixelButton accent onClick={() => setStarting(true)}>
                Set it up
              </PixelButton>
            ) : (
              <p>This copy of Dogear was built without it.</p>
            )}
          </div>
          <div className="choice cloud">
            <span>What leaves this PC</span>
            <p>
              Nothing, until you choose a project here. Then its open notes and test plans: your words, the pictures
              and videos, what the app said about where you were, the end of its log, and some of what a plan&apos;s
              commands printed.
            </p>
            <p>A note is deleted from the copy once it&apos;s fixed.</p>
          </div>
        </>
      )}
    </div>
  );
}

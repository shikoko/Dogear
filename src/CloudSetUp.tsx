import { useState } from "react";
import * as cloud from "./cloudApi";
import { PixelButton } from "./PixelButton";

interface Props {
  now: cloud.CloudCopy;
  problem: string;
  ask: (asked: Promise<unknown>) => Promise<void>;
}

/** Making a key at Cloudflare, and giving it to Dogear, which does the rest. */
export function CloudSetUp({ now, problem, ask }: Props) {
  const [key, setKey] = useState("");
  const busy = now.stage === "settingUp";
  return (
    <>
      <div className="choice cloud wide">
        <span>Set it up</span>
        <ol>
          <li>
            <i>1</i>
            <b>Make a key at Cloudflare</b>
            <p>
              The page opens with everything filled in. Press <b>Continue to summary</b>, then <b>Create token</b>, and
              copy what it shows.
            </p>
            <div className="row">
              <PixelButton disabled={busy} onClick={() => void ask(cloud.openCloudflare())}>
                Open Cloudflare
              </PixelButton>
            </div>
          </li>
          <li>
            <i>2</i>
            <b>Paste it here</b>
            <p aria-live="polite">
              {busy ? `${now.step}…` : "Dogear puts its own small server in your account. It can take a few minutes."}
            </p>
            <form
              className="row"
              onSubmit={(event) => {
                event.preventDefault();
                void ask(cloud.setUpCloudCopy(key));
              }}
            >
              <input
                type="password"
                aria-label="The key from Cloudflare"
                autoComplete="off"
                value={key}
                disabled={busy}
                onChange={(event) => setKey(event.target.value)}
              />
              <PixelButton accent submits disabled={busy || !key.trim()}>
                {busy ? "Setting up" : "Set up"}
              </PixelButton>
            </form>
          </li>
        </ol>
        {problem && !busy && (
          <p className="wrong" role="alert">
            {problem}
          </p>
        )}
      </div>
      <div className="choice cloud">
        <span>About the key</span>
        <p>It can only change servers and storage in your Cloudflare account, and see its name.</p>
        <p>
          Dogear keeps it with your Windows passwords, not in a file. It uses it to set up its server, and to bring it up
          to date later.
        </p>
        <p>
          You need a Cloudflare account with <b>R2</b> turned on.
        </p>
      </div>
    </>
  );
}

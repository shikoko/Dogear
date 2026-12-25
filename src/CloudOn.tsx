import { type ReactNode, useState } from "react";
import * as cloud from "./cloudApi";
import { copyText } from "./lib/clipboard";
import { amount, howFull, inGB } from "./lib/cloud";
import { ago } from "./lib/notes";
import { PixelButton, StateLine } from "./PixelButton";
import { Room } from "./Room";

interface Props {
  now: cloud.CloudCopy;
  names: Record<string, string>;
  problem: string;
  ask: (asked: Promise<unknown>) => Promise<void>;
}

/** Which projects are copied and how that's going, how to add it to Claude, and turning it off. */
export function CloudOn({ now, names, problem, ask }: Props) {
  const [sure, setSure] = useState(false);
  const deleting = now.stage === "deleting";
  return (
    <>
      <div className="choice cloud wide">
        <span>Copied from this PC</span>
        <State now={now} problem={problem} />
        <div className="projects">
          {now.projects.map(({ project, on, notes, size }) => (
            <label key={project}>
              <input
                type="checkbox"
                checked={on}
                disabled={deleting}
                onChange={(event) => void ask(cloud.copyProject(project, event.target.checked))}
              />
              {names[project] ?? project}
              <span>{on ? amount(notes, size) : "Not copied"}</span>
            </label>
          ))}
        </div>
        <Room full={howFull(now)}>{inGB(now)}</Room>
      </div>
      <div className="choice cloud">
        <span>Add it to Claude</span>
        <AddToClaude asked={now.asked} />
      </div>
      <div className="about-cloud">
        {sure || deleting ? (
          <>
            <p>
              This deletes the copy and its server from your Cloudflare account. Your notes stay on this PC. If you set it
              up again, you add it to Claude again too.
            </p>
            <PixelButton
              disabled={deleting}
              onClick={() => {
                setSure(false);
                void ask(cloud.turnOffCloudCopy());
              }}
            >
              {deleting ? "Deleting the copy" : "Delete the copy"}
            </PixelButton>
            {!deleting && <PixelButton onClick={() => setSure(false)}>Keep it</PixelButton>}
          </>
        ) : (
          <>
            <p>
              Dogear stops copying at 9 GB, before Cloudflare charges anything. Only you can mark a note as fixed.
            </p>
            <PixelButton onClick={() => setSure(true)}>Turn off and delete the copy</PixelButton>
          </>
        )}
      </div>
    </>
  );
}

function State({ now, problem }: { now: cloud.CloudCopy; problem: string }) {
  const last = now.copied ? `Last copied ${ago(now.copied)}` : undefined;
  if (now.stage === "deleting") return <StateLine>Deleting the copy…</StateLine>;
  if (problem) {
    return (
      <>
        <StateLine note={last}>Not copying</StateLine>
        <p className="wrong" role="alert">
          {problem}
        </p>
      </>
    );
  }
  if (now.offline) {
    return (
      <>
        <StateLine note={last}>Can&apos;t reach Cloudflare</StateLine>
        <p>
          {last
            ? "Dogear tries again every minute, and copies what's new then."
            : "A new server can take a few minutes before it answers. Dogear tries again every minute."}
        </p>
      </>
    );
  }
  if (now.left > 0) return <StateLine note={now.left === 1 ? "1 note left" : `${now.left} notes left`}>Copying</StateLine>;
  if (now.waiting > 0) {
    return (
      <>
        <StateLine note={now.waiting === 1 ? "1 note is waiting for room" : `${now.waiting} notes are waiting for room`}>
          Full
        </StateLine>
        <p>Nothing is lost: they&apos;re on this PC. Marking notes as fixed makes room.</p>
      </>
    );
  }
  if (!now.projects.some((it) => it.on)) return <StateLine note="Choose what to copy">Nothing is copied yet</StateLine>;
  return (
    <StateLine on note={now.copied ? `Copied ${ago(now.copied)}` : undefined}>
      On
    </StateLine>
  );
}

function AddToClaude({ asked }: { asked: cloud.CloudCopy["asked"] }) {
  const [copied, setCopied] = useState<"address" | "code" | null>(null);
  const [problem, setProblem] = useState("");

  function copy(what: "address" | "code") {
    setProblem("");
    const text = what === "address" ? cloud.cloudCopyAddress() : cloud.cloudCopyCode();
    text.then(copyText).then(
      () => setCopied(what),
      (reason: unknown) => setProblem(String(reason)),
    );
  }

  const address = (
    <PixelButton copies onClick={() => copy("address")}>
      {copied === "address" ? "Copied" : "Copy the address"}
    </PixelButton>
  );
  const code = (
    <PixelButton copies onClick={() => copy("code")}>
      {copied === "code" ? "Copied" : "Copy the code"}
    </PixelButton>
  );
  const wrong = problem && (
    <p className="wrong" role="alert">
      {problem}
    </p>
  );
  if (asked) {
    return (
      <>
        <StateLine on note={`Last used ${ago(asked.at)}`}>
          Connected
        </StateLine>
        <p>
          Say <b>check Dogear</b> in any chat with Claude, or in a session in the cloud.
        </p>
        {wrong}
        <div className="row">
          {address}
          {code}
        </div>
      </>
    );
  }
  return (
    <>
      <ol>
        <Step number={1} title="Copy the address">
          {address}
        </Step>
        <Step
          number={2}
          title="Add it as a connector"
          about={
            <>
              In Claude: <b>Customize</b>, <b>Connectors</b>, <b>Add</b>, <b>Add custom connector</b>. Paste the address
              there.
            </>
          }
        >
          <PixelButton
            onClick={() => {
              setProblem("");
              cloud.openConnectors().catch((reason: unknown) => setProblem(String(reason)));
            }}
          >
            Open Claude
          </PixelButton>
        </Step>
        <Step number={3} title="Paste the code when it asks">
          {code}
        </Step>
      </ol>
      {wrong}
    </>
  );
}

function Step({ number, title, about, children }: { number: number; title: string; about?: ReactNode; children: ReactNode }) {
  return (
    <li>
      <i>{number}</i>
      <b>{title}</b>
      {about && <p>{about}</p>}
      <div className="row">{children}</div>
    </li>
  );
}

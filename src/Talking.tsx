import { useState } from "react";
import { PixelButton, StateLine } from "./PixelButton";
import { Room } from "./Room";
import * as speech from "./speechApi";
import { useSpeaking } from "./useSpeaking";
import "./styles/talking.css";

interface Props {
  names: string[];
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** Talking to the note box instead of typing: getting what it needs, and the names it can't know. */
export function Talking({ names, change }: Props) {
  const { now, problem, ask } = useSpeaking();
  if (!now) return null;
  const turnOff = () => void ask(speech.turnOffSpeaking());
  const wrong = problem && (
    <p className="wrong" role="alert">
      {problem}
    </p>
  );
  return (
    <div className="choice talking">
      <span>Talking</span>
      {now.stage === "off" && (
        <>
          <StateLine>Off</StateLine>
          <p>
            Hold <b>Tab</b> in the note box and say what&apos;s wrong. Dogear writes it down, in English. Your voice
            stays on this PC, and isn&apos;t kept.
          </p>
          {wrong}
          {now.supported ? (
            <>
              <PixelButton accent onClick={() => void ask(speech.turnOnSpeaking())}>
                Turn it on
              </PixelButton>
              <p className="once">It downloads {Math.round(now.size / 1_000_000)} MB, once.</p>
            </>
          ) : (
            <p>This copy of Dogear was built without it.</p>
          )}
        </>
      )}
      {now.stage === "downloading" && (
        <>
          <StateLine>Downloading</StateLine>
          <Room full={now.percent / 100} tight={false}>
            {now.percent}%
          </Room>
          <p>You can go on using Dogear meanwhile.</p>
          <PixelButton onClick={turnOff}>Stop</PixelButton>
        </>
      )}
      {now.stage === "on" && (
        <>
          <StateLine on note={now.microphone}>
            On
          </StateLine>
          <p>
            Hold <b>Tab</b> in the note box and say what&apos;s wrong.
          </p>
          <Names key={names.join()} names={names} change={change} />
          {wrong}
          <PixelButton onClick={turnOff}>Turn it off</PixelButton>
        </>
      )}
    </div>
  );
}

/** Enter keeps them, and so does going somewhere else. */
function Names({ names, change }: Props) {
  const before = names.join(", ");
  const [text, setText] = useState(before);
  const keep = () => text !== before && void change(speech.setSpokenNames(text));
  return (
    <>
      <label>
        <b>Names it should know</b>
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && keep()}
          onBlur={keep}
        />
      </label>
      <p>Put commas between them. It knows your projects&apos; names already.</p>
    </>
  );
}

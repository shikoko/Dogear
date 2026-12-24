import { useEffect, useState } from "react";
import * as api from "./api";
import { CrossIcon } from "./icons";

interface Props {
  app: api.AppRule;
  recording: boolean;
  onRemove: () => void;
}

/** An app on the list, with a picture of it once there is one. */
export function AppCard({ app, recording, onRemove }: Props) {
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    void api.appPicture(app.exe).then((found) => {
      // The last picture stays until there's a new one: a recording has none at first.
      if (!gone && found) setPicture(found);
    });
    return () => {
      gone = true;
    };
  }, [app.exe, recording]);

  return (
    <li className="app">
      <div className="picture">
        {picture ? <img src={picture} alt="" /> : <span aria-hidden="true">{app.project.charAt(0)}</span>}
        {recording && <em>Recording now</em>}
      </div>
      <div className="name">
        <strong>{app.project}</strong>
        <span>{app.exe}</span>
        <button type="button" className="quiet" title="Remove" aria-label={`Remove ${app.exe}`} onClick={onRemove}>
          <CrossIcon />
        </button>
      </div>
    </li>
  );
}

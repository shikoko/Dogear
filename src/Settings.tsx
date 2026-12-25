import { useState } from "react";
import * as api from "./api";
import { CloudCopy } from "./CloudCopy";
import { Connect } from "./Connect";
import { MakingNotes } from "./MakingNotes";
import { RecordedApps } from "./RecordedApps";
import { SettingsSidebar } from "./SettingsSidebar";
import { Updates } from "./Updates";
import { useCloudCopy } from "./useCloudCopy";
import { useConnection } from "./useConnection";
import "./styles/page-top.css";
import "./styles/settings.css";

export type SettingsPage = "apps" | "noting" | "ai" | "cloud" | "updates";

const TITLES: Record<SettingsPage, string> = {
  apps: "Apps Dogear may record",
  noting: "Making a note",
  ai: "Your AI",
  cloud: "Cloud copy",
  updates: "Updates",
};

interface Props {
  now: api.Overview;
  /** Does it, and shows how things are after. True if it worked. */
  change: (asked: Promise<void>) => Promise<boolean>;
  /** To where you were before. */
  onBack: () => void;
}

/** The settings, a page for each kind, with a sidebar of their own. */
export function Settings({ now, change, onBack }: Props) {
  const { settings, update } = now;
  const [page, setPage] = useState<SettingsPage>("apps");
  const connection = useConnection();
  const copy = useCloudCopy();
  return (
    <>
      <SettingsSidebar page={page} onPage={setPage} onBack={onBack} now={now} connection={connection.now} copy={copy.now} />
      <main className="settings" key={page}>
        <header className="page-top">
          <h1 id="page">{TITLES[page]}</h1>
        </header>
        {page === "apps" && <RecordedApps now={now} change={change} />}
        {page === "noting" && <MakingNotes now={now} change={change} />}
        {page === "ai" && <Connect {...connection} />}
        {page === "cloud" && <CloudCopy {...copy} names={settings.names} />}
        {page === "updates" && <Updates update={update} auto={settings.autoUpdate} change={change} />}
      </main>
    </>
  );
}

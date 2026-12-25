import type { ReactNode } from "react";
import type { Connection, Overview } from "./api";
import type { CloudCopy } from "./cloudApi";
import { BackDots, SettingsDots, StatusDots, WarningDots } from "./dots";
import type { SettingsPage } from "./Settings";
import { Item } from "./Sidebar";
import "./styles/pixel-button.css";
import "./styles/settings-sidebar.css";

interface Props {
  page: SettingsPage;
  onPage: (page: SettingsPage) => void;
  onBack: () => void;
  now: Overview;
  /** Null until it's known. */
  connection: Connection | null;
  copy: CloudCopy | null;
}

/** The pages of the settings, and how each one is. */
export function SettingsSidebar({ page, onPage, onBack, now, connection, copy }: Props) {
  const { settings, update } = now;
  const to = (which: SettingsPage, name: string, how?: ReactNode) => (
    <Item on={page === which} onClick={() => onPage(which)}>
      <SettingsDots page={which} /> <b>{name}</b> {how}
    </Item>
  );
  return (
    <nav className="sidebar for-settings" aria-label="Settings">
      <button type="button" className="pixel" onClick={onBack}>
        <BackDots /> <b>Back</b>
      </button>
      <h2>Settings</h2>
      {to("apps", "Apps", <span>{settings.apps.length}</span>)}
      {to("noting", "Making a note", <span>{settings.shortcut}</span>)}
      {to("ai", "Your AI", connection && (connection.claude === "on" || connection.another ? <Good>Connected</Good> : <span>Off</span>))}
      {to("cloud", "Cloud copy", copy && howCopying(copy))}
      {to("updates", "Updates", update.stage === "ready" && <span className="needs-you">New</span>)}
    </nav>
  );
}

function howCopying({ stage, problem, offline, waiting }: CloudCopy): ReactNode {
  if (stage !== "on") return <span>Off</span>;
  if (!problem && !offline && waiting === 0) return <Good>On</Good>;
  return (
    <span className="needs-you" title={waiting > 0 ? "Full" : "Not copying"}>
      <WarningDots />
    </span>
  );
}

/** All is well with it, in the word it says. */
const Good = ({ children }: { children: string }) => (
  <span title={children}>
    <StatusDots status="fixed" />
  </span>
);

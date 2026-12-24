import type { ReactNode } from "react";
import { Wordmark } from "../../../src/dots";
import * as api from "./api";

/** Dogear's name in lights over what a step says. */
function Middle({ lit = 1, children }: { lit?: number; children: ReactNode }) {
  return (
    <main className="middle" data-tauri-drag-region>
      <Wordmark size={9} lit={lit} />
      {children}
    </main>
  );
}

function Problem({ children }: { children: string }) {
  return (
    <p className="problem" role="alert">
      {children}
    </p>
  );
}

/** What pressing the button does, by what's installed already. */
function kind({ installed, version }: api.Info): { button: string; says: string } {
  if (!installed) return { button: "Install", says: "Mark what's wrong in any app, the moment you see it." };
  if (!installed.version || installed.version === version) {
    return { button: "Install again", says: "This version is installed already." };
  }
  return { button: "Update", says: `Version ${installed.version} is installed. This makes it version ${version}.` };
}

interface WelcomeProps {
  info: api.Info;
  folder: string;
  problem: string;
  onInstall: () => void;
  onCustom: () => void;
}

export function Welcome({ info, folder, problem, onInstall, onCustom }: WelcomeProps) {
  const { button, says } = kind(info);
  return (
    <>
      <Middle>
        <p>{says}</p>
        <button type="button" className="main" onClick={onInstall}>
          {button}
        </button>
        <Problem>{problem}</Problem>
      </Middle>
      <footer>
        <span>{info.installed?.everyone ? "For everyone" : "Just for you"}</span>
        <span className="path">{folder}</span>
        {!info.installed && (
          <button type="button" className="quiet" onClick={onCustom}>
            Custom install
          </button>
        )}
      </footer>
    </>
  );
}

/** The name lights up as Dogear installs, and goes out as it's uninstalled. */
export function Working({ info, done, asks }: { info: api.Info; done: number; asks: boolean }) {
  const doing = info.uninstall ? "Uninstalling" : info.update || info.installed ? "Updating" : "Installing";
  const says = info.update ? "Dogear opens again in a moment." : "This takes a few seconds.";
  return (
    <Middle lit={info.uninstall ? 1 - done : done}>
      <h1>{doing}</h1>
      <p>{asks ? "Windows asks for an administrator first." : says}</p>
    </Middle>
  );
}

interface ReadyProps {
  shortcut: boolean;
  onShortcut: (on: boolean) => void;
  onOpen: () => void;
}

export function Ready({ shortcut, onShortcut, onOpen }: ReadyProps) {
  return (
    <Middle>
      <h1>Dogear is ready</h1>
      <p>You&apos;ll find it in the Start menu.</p>
      <button type="button" className="main" onClick={onOpen}>
        Open Dogear
      </button>
      <label className="tick">
        <input type="checkbox" checked={shortcut} onChange={(event) => onShortcut(event.target.checked)} />
        Add a shortcut to the desktop
      </label>
    </Middle>
  );
}

interface FailedProps {
  info: api.Info | null;
  problem: string;
  onAgain: () => void;
  onOpen: () => void;
}

export function Failed({ info, problem, onAgain, onOpen }: FailedProps) {
  const what = info?.uninstall ? "uninstalled" : info?.update ? "updated" : "installed";
  return (
    <Middle lit={0}>
      <h1>Dogear couldn&apos;t be {what}</h1>
      <Problem>{problem}</Problem>
      <button type="button" className="main" onClick={onAgain}>
        {info ? "Try again" : "Close"}
      </button>
      {info?.update && (
        <button type="button" className="quiet" onClick={onOpen}>
          Open Dogear as it is
        </button>
      )}
    </Middle>
  );
}

function Notes({ folder }: { folder: string }) {
  return (
    <footer>
      <span>Your notes</span>
      <span className="path">{folder}</span>
      <button type="button" className="quiet" onClick={() => void api.showNotes()}>
        Show in Explorer
      </button>
    </footer>
  );
}

export function Uninstall({ info, problem, onUninstall }: { info: api.Info; problem: string; onUninstall: () => void }) {
  return (
    <>
      <Middle>
        <h1>Uninstall Dogear?</h1>
        <p>{info.notes ? "Your notes and settings stay where they are." : "You can install it again at any time."}</p>
        <button type="button" className="main" onClick={onUninstall}>
          Uninstall
        </button>
        <Problem>{problem}</Problem>
      </Middle>
      {info.notes && <Notes folder={info.notes} />}
    </>
  );
}

export function Uninstalled({ info, onClose }: { info: api.Info; onClose: () => void }) {
  return (
    <>
      <Middle lit={0}>
        <h1>Dogear is uninstalled</h1>
        <p>{info.notes && "Your notes are still here. Delete their folder if you don't need them."}</p>
        <button type="button" className="main" onClick={onClose}>
          Close
        </button>
      </Middle>
      {info.notes && <Notes folder={info.notes} />}
    </>
  );
}

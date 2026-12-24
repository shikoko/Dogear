import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useRef, useState } from "react";
import { CrossIcon, MinimizeIcon } from "../../../src/icons";
import * as api from "./api";
import { Custom } from "./Custom";
import { Failed, Ready, Uninstall, Uninstalled, Welcome, Working } from "./steps";
import { useProgress } from "./useProgress";

type Step = "loading" | "welcome" | "custom" | "working" | "ready" | "failed" | "uninstall" | "uninstalled";

const RUNNING = "Dogear is open. Quit it from its icon by the clock, then try again.";
const close = () => void getCurrentWindow().close();

/** The setup's window: it installs Dogear, updates it, or uninstalls it. */
export function Setup() {
  const [info, setInfo] = useState<api.Info | null>(null);
  const [step, setStep] = useState<Step>("loading");
  const [everyone, setEveryone] = useState(false);
  const [folder, setFolder] = useState("");
  const [problem, setProblem] = useState("");
  const [shortcut, setShortcut] = useState(true);
  const { done, run } = useProgress();
  const started = useRef(false);

  /** Does it with the progress showing, then goes on to `next`. */
  const work = useCallback(
    async (size: number, job: () => Promise<void>, next: Step) => {
      setProblem("");
      setStep("working");
      try {
        await run(size, job);
        setStep(next);
      } catch (reason) {
        setProblem(String(reason));
        setStep("failed");
      }
    },
    [run],
  );

  useEffect(() => {
    // Once only: asking again would start an update twice.
    if (started.current) return;
    started.current = true;
    api.info().then(
      (found) => {
        setInfo(found);
        setEveryone(found.installed?.everyone ?? false);
        setFolder(found.installed?.folder ?? found.justMeFolder);
        // The program closes itself after an update.
        if (found.update) void work(found.size, api.update, "working");
        else setStep(found.uninstall ? "uninstall" : "welcome");
      },
      (reason) => {
        setProblem(String(reason));
        setStep("failed");
      },
    );
  }, [work]);

  async function unlessRunning(go: () => Promise<void>) {
    if (await api.running().catch(() => false)) setProblem(RUNNING);
    else await go();
  }

  async function install() {
    if (!info) return;
    const check = await api.checkFolder(folder, everyone);
    if (check.ok) return unlessRunning(() => work(info.size, () => api.install(folder, everyone), "ready"));
    setProblem(
      check.problem === "admin"
        ? "Only an administrator can install there. Choose another folder, or install for everyone."
        : (check.problem ?? "Dogear can't be installed there."),
    );
  }

  function choose(forEveryone: boolean, where: string) {
    setProblem("");
    setEveryone(forEveryone);
    setFolder(where);
  }

  async function finish(open: boolean) {
    try {
      if (open) await api.open(folder, shortcut);
      else if (shortcut) await api.addShortcut(folder);
      close();
    } catch (reason) {
      setProblem(String(reason));
      setStep("failed");
    }
  }

  function again() {
    setProblem("");
    if (!info) close();
    else if (info.update) void work(info.size, api.update, "working");
    else setStep(info.uninstall ? "uninstall" : "welcome");
  }

  return (
    <div className="setup" data-tauri-drag-region>
      <header data-tauri-drag-region>
        <span>Setup {info && info.version !== "dev" && info.version}</span>
        <button type="button" aria-label="Minimize" onClick={() => void getCurrentWindow().minimize()}>
          <MinimizeIcon />
        </button>
        <button
          type="button"
          aria-label="Close"
          disabled={step === "working"}
          onClick={() => (step === "ready" ? void finish(false) : close())}
        >
          <CrossIcon />
        </button>
      </header>
      {info && step === "welcome" && (
        <Welcome info={info} folder={folder} problem={problem} onInstall={() => void install()} onCustom={() => setStep("custom")} />
      )}
      {info && step === "custom" && (
        <Custom
          info={info}
          everyone={everyone}
          folder={folder}
          problem={problem}
          onChoose={choose}
          onInstall={() => void install()}
          onBack={() => {
            choose(false, info.justMeFolder);
            setStep("welcome");
          }}
        />
      )}
      {info && step === "working" && <Working info={info} done={done} asks={everyone} />}
      {step === "ready" && (
        <Ready shortcut={shortcut} onShortcut={setShortcut} onOpen={() => void finish(true)} />
      )}
      {step === "failed" && (
        <Failed
          info={info}
          problem={problem}
          onAgain={again}
          onOpen={() => void api.open(folder, false).then(close, (reason) => setProblem(String(reason)))}
        />
      )}
      {info && step === "uninstall" && (
        <Uninstall
          info={info}
          problem={problem}
          onUninstall={() => void unlessRunning(() => work(info.size, api.uninstall, "uninstalled"))}
        />
      )}
      {info && step === "uninstalled" && <Uninstalled info={info} onClose={close} />}
    </div>
  );
}

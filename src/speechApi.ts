// What the windows ask about talking instead of typing. The shapes match speech_page.rs and hear/src/lib.rs.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface Speaking {
  stage: "off" | "downloading" | "on";
  /** False for a copy of Dogear that was built without the program that listens. */
  supported: boolean;
  /** How much of the download is here. */
  percent: number;
  /** How many bytes there are to download. */
  size: number;
  /** The one that was used last. Empty until you've talked. */
  microphone: string;
  problem: string;
}

/** What's heard while you talk. `number` is the one you gave to `listenToMe`. */
export type Told = { number: number } & (
  | { told: "listening"; microphone: string }
  /** From 0 to 1, many times a second. */
  | { told: "loud"; loud: number }
  | { told: "writing" }
  /** Empty if there were no words in it. */
  | { told: "said"; text: string }
  | { told: "problem"; problem: string }
);

export const speaking = () => invoke<Speaking>("speaking");
export const turnOnSpeaking = () => invoke<void>("turn_on_speaking");
/** Stops the download too. */
export const turnOffSpeaking = () => invoke<void>("turn_off_speaking");
export const setSpokenNames = (names: string) => invoke<void>("set_spoken_names", { names });
export const listenToMe = (number: number) => invoke<void>("listen_to_me", { number });
export const writeItDown = () => invoke<void>("write_it_down");
export const forgetIt = () => invoke<void>("forget_it");

export const onSpeaking = (then: () => void) => listen("speech", then);
export const onTalk = (then: (told: Told) => void) => listen<Told>("talk", (event) => then(event.payload));

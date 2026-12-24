import { Fragment } from "react";
import { inParts } from "./lib/plans";

/** What Claude wrote, with what it put between backticks as code. */
export const Words = ({ text }: { text: string }) =>
  inParts(text).map(({ words, code }, index) => (code ? <code key={index}>{words}</code> : <Fragment key={index}>{words}</Fragment>));

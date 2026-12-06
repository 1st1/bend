import "./visuals.css";
import { createPortal } from "react-dom";

export type KeyCue = { label: string; keys: readonly string[] };

export function Keycast({ cue }: { cue: KeyCue | null }) {
  return (
    cue &&
    createPortal(
      <div className="keycast" role="status" aria-label={cue.label}>
        {cue.keys.map((key) => (
          <kbd key={key}>{key}</kbd>
        ))}
        <span>{cue.label}</span>
      </div>,
      document.body,
    )
  );
}

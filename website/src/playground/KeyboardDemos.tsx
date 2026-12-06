import { useState } from "react";
import { Keycast, type KeyCue } from "../showcase/Keycast";
import { typeText, usePlayback } from "../showcase/playback";
import { atlas } from "../bend/catalog";
import type { Axis } from "../bend/workspace";

const chords = [
  { axis: "horizontal", keys: ["⌘", "D"], label: "Split right" },
  { axis: "vertical", keys: ["⇧", "⌘", "D"], label: "Split below" },
] as const;

export function KeyboardDemos({
  prepare,
  split,
  address,
  type,
  submit,
}: {
  prepare(): void;
  split(axis: Axis): void;
  address(): void;
  type(value: string): void;
  submit(): void;
}) {
  const [cue, show] = useState<KeyCue | null>(null);
  const playback = usePlayback();
  function play(chord: (typeof chords)[number]) {
    return playback(async (clock) => {
      clock.signal.addEventListener("abort", () => show(null), { once: true });
      prepare();
      show(chord);
      await clock.wait(320);
      split(chord.axis);
      await clock.wait(640);
      show({ keys: ["⌘", "L"], label: "Open address" });
      address();
      await clock.wait(480);
      show(null);
      await typeText(clock, atlas.url.replace(/^https:\/\//, ""), type);
      await clock.wait(440);
      show({ keys: ["↩"], label: "Open page" });
      await clock.wait(180);
      submit();
      await clock.wait(650);
    });
  }
  return (
    <>
      {chords.map((chord) => (
        <button
          key={chord.axis}
          onClick={() => play(chord)}
          aria-label={`Show ${chord.label} shortcut`}
          title={`Show ${chord.label} and type an address`}
        >
          {chord.label} demo
        </button>
      ))}
      <Keycast cue={cue} />
    </>
  );
}

import { useState } from "react";
import { ChevronDown } from "lucide-react";

// Bend's native bend://start and bend://guide both mount the shortcut sheet.
const groups = [
  [
    ["Open location", "⌘L"],
    ["New tab", "⌘T"],
    ["New window", "⌘N"],
    ["Close pane", "⌘W"],
    ["Close tab", "⇧⌘W"],
    ["Reopen closed pane or tab", "⇧⌘T"],
  ],
  [
    ["Split right", "⌘D"],
    ["Split below", "⇧⌘D"],
    ["Zoom pane", "⇧⌘↩"],
    ["Toggle sidebar", "⇧⌘S"],
  ],
  [
    ["Back", "⌘["],
    ["Forward", "⌘]"],
    ["Reload page", "⌘R"],
    ["Find in page", "⌘F"],
    ["Find next", "⌘G"],
    ["Find previous", "⇧⌘G"],
    ["Zoom in", "⌘+"],
    ["Zoom out", "⌘−"],
    ["Actual size", "⌘0"],
  ],
  [
    ["Show history", "⌘Y"],
    ["Settings", "⌘,"],
  ],
];
export function StartPage() {
  const [more, setMore] = useState(false);
  return (
    <section className="start-page" aria-label="Bend keyboard shortcuts">
      <div className="shortcut-sheet">
        {groups.slice(0, more ? groups.length : 2).map((group, i) => (
          <dl key={i}>
            {group.map(([label, keys]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{keys}</dd>
              </div>
            ))}
          </dl>
        ))}
        <button aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? "See less" : "See more"} <ChevronDown size={10} />
        </button>
      </div>
    </section>
  );
}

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
  const groupList = (group: string[][], i: number) => (
    <dl key={i}>
      {group.map(([label, keys]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{keys}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <section className="start-page" aria-label="Bend keyboard shortcuts">
      <div className="shortcut-sheet">
        {groups.slice(0, 2).map(groupList)}
        <div
          className="shortcut-extra"
          data-open={more}
          inert={!more}
          aria-hidden={!more}
        >
          <div>
            <section>{groups.slice(2).map(groupList)}</section>
          </div>
        </div>
        <button aria-expanded={more} onClick={() => setMore(!more)}>
          <span className="shortcut-label">
            <span aria-hidden={more}>See more</span>
            <span aria-hidden={!more}>See less</span>
          </span>
          <ChevronDown size={10} />
        </button>
      </div>
    </section>
  );
}

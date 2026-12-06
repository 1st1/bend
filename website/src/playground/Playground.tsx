import "./site.css";
import { useRef, useState } from "react";
import {
  Search,
  Command,
  History,
  PanelRight,
  RotateCcw,
  Ellipsis,
  Layers,
} from "lucide-react";
import Bend, { type WorkspaceControls } from "../bend/Bend";
import { atlas, journal } from "../bend/catalog";
import type { Chapter } from "../bend/workspace";
import { TilingDemos } from "./TilingDemos";
import { KeyboardDemos } from "./KeyboardDemos";
const chapters: [Chapter, string][] = [
  ["workspace", "The sidebar"],
  ["panes", "Split panes"],
  ["chat", "Tab chat"],
  ["media", "Mini-player"],
  ["keys", "Quick commands"],
];
const sections = ["General ergonomics", "Tiling browser", "AI"] as const;

export function Playground() {
  return (
    <Bend>
      {(surface, controls) => (
        <section
          id="playground"
          className="playground"
          aria-label="Bend playground"
          onContextMenuCapture={(event) => event.preventDefault()}
        >
          <div className="stage">
            <div
              className="stage-grain"
              style={{
                backgroundImage: `url("${import.meta.env.BASE_URL}golden-gate.jpg")`,
              }}
              aria-hidden="true"
            />
            {surface}
          </div>
          <Dock {...controls} />
        </section>
      )}
    </Bend>
  );
}

function Dock({
  reset,
  replay,
  chapter,
  chatOpen,
  opaque,
  open,
  send,
  ask,
  tour,
  toggleOpaque,
  openTabs,
  dismissDrawer,
  split,
  typeAddress,
  submitAddress,
}: WorkspaceControls) {
  const [section, setSection] = useState<(typeof sections)[number]>(
    sections[0],
  );
  const experiments = useRef<HTMLDivElement>(null);
  return (
    <>
      <div
        className="demo-access"
        role="group"
        aria-label="Playground controls"
      >
        <div
          className="dock-tabs"
          role="tablist"
          aria-label="Playground topics"
        >
          {sections.map((name, i) => (
            <button
              key={name}
              role="tab"
              id={`dock-tab-${i}`}
              aria-controls="dock-panel"
              aria-selected={section === name}
              tabIndex={section === name ? 0 : -1}
              onKeyDown={(e) => {
                const next =
                  e.key === "ArrowLeft"
                    ? (i + 2) % 3
                    : e.key === "ArrowRight"
                      ? (i + 1) % 3
                      : e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? 2
                          : -1;
                if (next >= 0) {
                  e.preventDefault();
                  const tab = e.currentTarget.parentElement!.children[
                    next
                  ] as HTMLButtonElement;
                  tab.focus();
                  tab.click();
                }
              }}
              onClick={() => {
                setSection(name);
                if (name === "AI" && !chatOpen) send({ type: "chat" });
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div
          className="dock-actions"
          id="dock-panel"
          role="tabpanel"
          aria-labelledby={`dock-tab-${sections.indexOf(section)}`}
        >
          {section === sections[0] && (
            <>
              <a href="?app" className="desktop-launch">Open desktop</a>
              <button onClick={() => open("address")}>
                <Search />
                Address
              </button>
              <button onClick={() => open("commands")}>
                <Command />
                Commands
              </button>
              <button onClick={() => open("recent")}>
                <History />
                Recent tabs
              </button>
            </>
          )}
          {section === "Tiling browser" && (
            <>
              <TilingDemos
                replay={replay}
                prepare={() => openTabs([journal.url, atlas.url], true)}
                done={dismissDrawer}
              />
              <KeyboardDemos
                prepare={() => openTabs([journal.url])}
                split={split}
                address={() => open("address")}
                type={typeAddress}
                submit={submitAddress}
              />
            </>
          )}
          {section === "AI" && (
            <>
              <button
                aria-pressed={chatOpen}
                onClick={() => send({ type: "chat" })}
              >
                <PanelRight />
                Chat
              </button>
              <button
                onClick={() => {
                  if (!chatOpen) send({ type: "chat" });
                  ask("Compare the open panes.");
                }}
              >
                Compare open panes
              </button>
            </>
          )}
          <button
            aria-label="Reset workspace"
            title="Reset workspace and center window"
            onClick={reset}
          >
            <RotateCcw />
          </button>
          <button
            aria-label="Experiments"
            title="Experiments"
            popoverTarget="experiments"
          >
            <Ellipsis />
          </button>
        </div>
      </div>
      <div
        id="experiments"
        ref={experiments}
        popover="auto"
        className="chapter-nav"
        aria-label="Experiments"
      >
        <strong>Workspace presets</strong>
        {chapters.map(([id, label], i) => (
          <button
            key={id}
            aria-pressed={chapter === id}
            onClick={() => {
              experiments.current?.hidePopover();
              tour(id);
            }}
          >
            <span>0{i + 1}</span> {label}
          </button>
        ))}
        <button
          aria-pressed={opaque}
          onClick={() => {
            toggleOpaque();
            experiments.current?.hidePopover();
          }}
        >
          <Layers size={14} /> Opaque chrome
        </button>
      </div>
    </>
  );
}

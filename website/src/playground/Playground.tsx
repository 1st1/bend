import {Popover,PopoverTrigger,PopoverContent} from "@ui-sdk/react/popover";
import {Tabs,TabsList,TabsTab,TabsPanel} from "@ui-sdk/react/tabs";
import {Toggle} from "@ui-sdk/react/toggle";
import "./site.css";
import { useState } from "react";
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
          <div className="stage" onPointerDown={e=>{
            if(e.target===e.currentTarget || (e.target as Element).matches(".stage-grain")){
              e.preventDefault();e.currentTarget.querySelector<HTMLElement>("[data-macos-window]")?.focus({preventScroll:true});
            }
          }}>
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
  const [experiments,setExperiments]=useState(false);
  return (
    <>
      <Popover open={experiments} onOpenChange={setExperiments}><Tabs role="group" className="demo-access" aria-label="Playground controls" value={section} loop onValueChange={name=>{
        if(!name)return;setSection(name);if(name==='AI'&&!chatOpen)send({type:'chat'});
      }}>
        <TabsList className="dock-tabs" aria-label="Playground topics">
          {sections.map(name=><TabsTab key={name} value={name}>{name}</TabsTab>)}
        </TabsList>
        <TabsPanel className="dock-actions" key={section} value={section}>
          {section === sections[0] && (
            <>
              <a href="?cinema" className="desktop-launch">Split study ↗</a>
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
              <Toggle
                pressed={chatOpen}
                onPressedChange={() => send({ type: "chat" })}
              >
                <PanelRight />
                Chat
              </Toggle>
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
          <PopoverTrigger
            aria-label="Experiments"
            title="Experiments"
          >
            <Ellipsis />
          </PopoverTrigger>
        </TabsPanel>
      </Tabs>
      <PopoverContent side="top" align="end" sideOffset={10}
        id="experiments"
        className="chapter-nav"
        aria-label="Experiments"
      >
        <strong>Workspace presets</strong>
        {chapters.map(([id, label], i) => (
          <button
            key={id}
            aria-pressed={chapter === id}
            onClick={() => {
              setExperiments(false);
              tour(id);
            }}
          >
            <span>0{i + 1}</span> {label}
          </button>
        ))}
        <Toggle
          pressed={opaque}
          onPressedChange={() => {
            toggleOpaque();
            setExperiments(false);
          }}
        >
          <Layers size={14} /> Opaque chrome
        </Toggle>
      </PopoverContent></Popover>
    </>
  );
}

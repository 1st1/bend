import {SplitTree} from "../bend/SplitTree";
import "../bend/app.css";
import "./reference.css";
import { PanelsLeftRight } from "lucide-react";
import { Favorites, ResultRow, TabRow } from "../bend/Chrome";
import { leaf, makeTab, type Tree } from "../bend/workspace";
// Isolated real components, just as the AppKit exporter isolates native views.
export function ReferenceScene() {
  const tree: Tree = {
    id: "x",
    axis: "horizontal",
    ratio: 0.5,
    a: leaf("a", "bend://start"),
    b: {
      id: "y",
      axis: "vertical",
      ratio: 0.5,
      a: leaf("b", "bend://start"),
      b: leaf("c", "bend://start"),
    },
  };
  return (
    <div className="reference-scene bend-surface">
      <div data-ref="sidebar-row">
        <TabRow sidebarWidth={250}
          tab={makeTab("field", leaf("p", "https://field.example/notes"))}
        />
      </div>
      <div data-ref="favorites">
        <Favorites
          urls={[
            "https://atlas.example",
            "https://field.example",
            "https://studio.example",
          ]}
        />
      </div>
      <div data-ref="popup-row">
        <ResultRow
          title="Split Right"
          detail="Open a page beside this pane"
          icon={<PanelsLeftRight />}
        />
      </div>
      <div data-ref="panes">
        <SplitTree
          tree={tree}
          resize={() => {}}
          render={(p) => <div>{p.id}</div>}
        />
      </div>
    </div>
  );
}

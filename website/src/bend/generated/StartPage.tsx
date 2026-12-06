// Generated from BrowserView.swift#StartPage. Run npm run swiftui:generate.
import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";
import { GeometryReader, indices, white, useReducedMotion, useSwiftAnimation } from "../../macos/swiftui";
import shortcutGroups from "./shortcuts.json";

export function StartPage() {
  const reduceMotion = useReducedMotion();
  const [showsMore, setShowsMore] = useState(false);
  const [moreButtonHovered, setMoreButtonHovered] = useState(false);
  const {root, animate} = useSwiftAnimation();
  return (
    <section className={"swift-surface"} data-reflected-view={"StartPage"} aria-label={"Bend keyboard shortcuts"} ref={root}>
      <GeometryReader>
        {(geometry) => (
          <div className={"swift-scroll"}>
            <div className={"swift-frame"} style={{maxWidth: "100%", minHeight: geometry.size.height}}>
              <div className={"swift-padding"} style={{padding: 28}}>
                <div className={"swift-frame"} style={{maxWidth: 320}}>
                  <div className={"swift-vstack"} style={{gap: 22, fontSize: 13, color: white(0.42)}}>
                    {indices(((showsMore ? shortcutGroups.length : 2)), 0).map((group) => {
                      return (<Fragment key={group}>
                        <div className={"swift-vstack"} data-swift-offset={(reduceMotion ? null : -8) ?? undefined} style={{gap: 10}}>
                          {indices(shortcutGroups[group].length).map((index) => {
                            const shortcut = shortcutGroups[group][index];
                            return (<Fragment key={index}>
                              <span className={"swift-hstack"} role={"group"} aria-label={[shortcut[0], shortcut[1]].join(" ")} style={{alignItems: "baseline", gap: 24}}>
                                <span aria-hidden={true}>
                                  {shortcut[0]}
                                </span>
                                <span className={"swift-spacer"} aria-hidden={true} style={{minWidth: 0}} />
                                <span aria-hidden={true} style={{fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap", flexShrink: 0}}>
                                  {shortcut[1]}
                                </span>
                              </span>
                            </Fragment>);
                          })}
                        </div>
                      </Fragment>);
                    })}
                    <div className={"swift-frame"} style={{maxWidth: "100%"}}>
                      <button className={"swift-button"} type={"button"} onClick={() => animate((reduceMotion ? null : 0.28), () => setShowsMore(was => !was))} data-swift-move={""} onMouseEnter={() => setMoreButtonHovered(true)} onMouseLeave={() => setMoreButtonHovered(false)} aria-description={(showsMore ? "Expanded" : "Collapsed")} aria-expanded={showsMore}>
                        <span className={"swift-hstack"} style={{gap: 6, fontSize: 12, fontWeight: 500, color: white((moreButtonHovered ? 0.65 : 0.48)), paddingInline: 12, paddingBlock: 6, background: white((moreButtonHovered ? 0.08 : 0.045)), borderRadius: "9999px"}}>
                          <span className={"swift-zstack"} role={"group"} aria-label={(showsMore ? "See less" : "See more")}>
                            <span aria-hidden={true} style={{opacity: (showsMore ? 0 : 1)}}>
                              {"See more"}
                            </span>
                            <span aria-hidden={true} style={{opacity: (showsMore ? 1 : 0)}}>
                              {"See less"}
                            </span>
                          </span>
                          <ChevronDown aria-hidden={true} size={"1em"} style={{fontSize: 10, fontWeight: 500, transform: `rotate(${(showsMore ? 180 : 0)}deg)`}} />
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </GeometryReader>
    </section>
  );
}

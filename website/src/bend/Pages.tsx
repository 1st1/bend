import {linkHit,type LinkTarget} from "./linkTarget";
import { ArrowUpRight, Mountain, Play, MapPin } from "lucide-react";
import { atlas, docs, film, journal, library, type Doc } from "./catalog";
import { Screen, type Film } from "./Player";
import { StartPage } from "./generated/StartPage";
import { visitedURLs, type History } from "./history";
import readingList from "./reading-list.html?raw";
import chromeCSS from "./generated/chrome.css?raw";
// Render the bundled publication without opening a second browsing context or
// leaking its document-wide styles into the desktop containing the thumbnail.
export function paintReadingList(host:HTMLElement|null){
  if(!host || host.shadowRoot)return;
  const doc=new DOMParser().parseFromString(readingList,'text/html');
  host.attachShadow({mode:'open'}).append(...doc.querySelectorAll('head style'),doc.body);
}
export function PageContent({
  doc,
  go, linkContext,
  movie,
  mediaVisible,
  borrowed,
  play,
  restore,
  history,
  preview = false,
}: {
  doc: Doc;
  linkContext?:{source:string;open:(target:LinkTarget)=>void};
  go: (url: string,newTab?:boolean) => void;
  movie?: Film;
  mediaVisible: boolean;
  borrowed: boolean;
  play: () => void;
  restore: () => void;
  history: History;
  preview?: boolean;
}) {
  if(preview && doc.kind==="index")return <div ref={paintReadingList}/>;
  if (doc.kind === "index")
    return (
      <iframe
        className="sample-webview"
        title={doc.title}
        srcDoc={readingList.replace(
          "</head>",
          `<style>
          ${chromeCSS}
          html, body { overscroll-behavior: contain; }
          html { color-scheme:light; background:transparent; contain:paint; scrollbar-width:none; scroll-padding-top:var(--bend-pane-header-height); }
          html::before { content:""; display:block; height:var(--bend-pane-header-height); }
          body { min-height:calc(100vh - var(--bend-pane-header-height)); }
        </style></head>`,
        )}
        onLoad={(e) => {
          // This local publication runs in its own document, like the WKWebView.
          const frame=e.currentTarget, page = frame.contentDocument;
          if (page) {
            // Context-menu events inside the publication don't reach the workspace.
            const context=(event:MouseEvent|KeyboardEvent)=>{
              const target=linkContext && linkHit(event,linkContext.source,frame);
              if(target){event.preventDefault();linkContext!.open(target)}
            };
            page.oncontextmenu = event=>{event.preventDefault();context(event)};
            page.onkeydown = event=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10')context(event)};
            page.onclick = (event) => {
              const link = (event.target as Element)?.closest("a");
              if (link) {
                event.preventDefault();
                go(link.href,(event.metaKey || event.ctrlKey) && event.shiftKey);
              }
            };
          }
        }}
      />
    );
  if (doc.kind === "signal") return <article className="night-signal">
    <header><small>{doc.eyebrow} · ISSUE 07</small><h1>Night Signal<span>.</span></h1></header>
    <div className="signal-art" aria-hidden="true"/>
    <small>01 / FIELD REPORT</small><h2>The city after the last screen goes dark</h2>
    <p>From the roof of the tram depot, the skyline looks switched off. Then your eyes adjust. A red dot blinks above the water tower. Down on the rails, a pair of green lamps marks the way home.</p>
    <small>02 / SOUND CHECK</small><h2>A radio for the hour between stations</h2>
    <p>At two in the morning the repair shop is quiet enough to hear the dial turn. Half a millimeter separates a trumpet solo from a weather report a hundred miles away.</p>
    <small>03 / DISPLAY DESK</small><h2>What black looks like with the lights out</h2>
    <p>We put two displays beside an open window and waited for sunset. By midnight, the biggest difference between them was the reflection of a single streetlight.</p>
  </article>;
  if (doc.kind === "news")
    return (
      <article className="hacker-notes">
        <h2>{doc.title}</h2>
        <ol>
          {([
            [atlas, "Show HN: A contour map of the north traverse", "82 points by tess"],
            [journal, "What a ridge looks like from the valley floor", "46 points by rui"],
            [film, "Ridgeline: a moving study in eight seconds", "31 points by sam"],
            [library, "A reading list for the trail", "18 points by jo"],
          ] as const).map(([{url, host}, headline, byline]) => {
            return <li key={url}>
              <a href={url} onClick={e=>{e.preventDefault(); go(url,(e.metaKey||e.ctrlKey)&&e.shiftKey)}}>{headline}</a>{" "}
              <small>({host})</small><footer>{byline}</footer>
            </li>;
          })}
        </ol>
      </article>
    );
  if (doc.kind === "external") {
    if (preview) return <article className="nativepage">{doc.host}</article>;
    return <div className="live-site">
      <iframe key={doc.url} title={`Live site: ${doc.host}`} src={doc.url}
        referrerPolicy="no-referrer" sandbox="allow-scripts allow-forms allow-presentation" />
      <footer><span>Some sites block embedding.</span> <a href={doc.url} target="_blank" rel="noopener noreferrer">Open in new tab ↗</a></footer>
    </div>;
  }
  if (doc.url === "bend://start" || doc.url === "bend://guide")
    return <StartPage key={doc.url} />;
  if (doc.kind === "native")
    return (
      <article className="nativepage">
        <span className="kicker">BEND / BUILT-IN</span>
        <h2>{doc.title}</h2>
        <p>
          {
            {
              "bend://start":
                "A fresh pane. Pick a page or open the address bar.",
              "bend://guide":
                "Drag a pane title to the edge of another pane to tile the two. Drag the divider to resize them.",
              "bend://log":
                "Live sidebar video, site-enabled tools in chat, and a workspace that keeps your train of thought.",
              "bend://chats":
                "Conversations belong to individual tabs. Open Chat in the toolbar to continue.",
              "bend://history": "Pages visited in this demo session.",
            }[doc.url]
          }
        </p>
        <div className="bookmarks">
          {(doc.url === "bend://history"
            ? visitedURLs(history)
            : docs.slice(0, 4).map((d) => d.url)
          ).map((u) => (
            <button key={u} data-link-url={u} onClick={() => go(u)}>
              {docs.find((d) => d.url === u)?.title ?? u}
              <ArrowUpRight />
            </button>
          ))}
        </div>
      </article>
    );
  if (doc.kind === "film" && borrowed)
    return (
      <div className="returned">
        <span>▣</span>
        <p>This video is playing in the sidebar.</p>
        <button onClick={restore}>Return to Tab</button>
      </div>
    );
  return (
    <article className={"paper " + doc.kind}>
      <div className="paperbrand">
        <span>
          <Mountain size={17} />
          {doc.kind === "atlas"
            ? "ATLAS OFFICE"
            : doc.kind === "film"
              ? "STUDIO / 06"
              : "FIELDWORK"}
        </span>
        <small>
          {doc.kind === "atlas" ? "SURVEY DESK" : "INDEPENDENT EDITIONS"}
        </small>
      </div>
      {doc.kind === "journal" ? (
        <>
          <div className="editorial">
            <div className="kicker">
              FIELD JOURNAL <b> / </b> № 018
            </div>
            <h2>
              Reading
              <br />
              <i>the ridgeline.</i>
            </h2>
            <div className="byline">
              North traverse <span>·</span> A field study
            </div>
          </div>
          <figure className="landscape">
            <img
              src={import.meta.env.BASE_URL + "ridge.svg"}
              alt="Layered green mountain ridges in low evening light"
            />
            <figcaption>
              FIG. 01 <span>NORTH TRAVERSE, 18:42</span>
            </figcaption>
          </figure>
          <div className="copy">
            <h3>A line, seen from below.</h3>
            <p>
              {doc.summary} We set out at first light with a notebook, a folded
              map, and no particular hurry.
            </p>
            <button className="paperlink" data-link-url={atlas.url} onClick={() => go(atlas.url)}>
              Open the ridge survey <ArrowUpRight size={13} />
            </button>
          </div>
        </>
      ) : doc.kind === "atlas" ? (
        <>
          <div className="editorial">
            <div className="kicker">CARTOGRAPHIC SERIES / 04</div>
            <h2>
              North <i>traverse.</i>
            </h2>
          </div>
          <div className="map">
            <svg
              viewBox="0 0 500 270"
              aria-label="Topographic map of the north traverse"
              role="img"
            >
              <g fill="none" stroke="#6d846e" strokeWidth="1">
                {Array.from({ length: 38 }, (_, i) => (
                  <path
                    key={i}
                    d={`M-40 ${30 + i * 6} C75 ${-85 + i * 5} 95 ${180 + i * 4} 220 ${97 + i * 5} S355 ${-46 + i * 6} 550 ${20 + i * 8}`}
                  />
                ))}
              </g>
              <path
                d="M24 212Q120 110 180 135T320 116T466 45"
                fill="none"
                stroke="#a44e2e"
                strokeWidth="3"
                strokeDasharray="6 4"
              />
              <circle cx="320" cy="116" r="5" fill="#a44e2e" />
            </svg>
            <span>
              <MapPin size={12} /> THE SADDLE
            </span>
          </div>
          <div className="stats">
            <div>
              <small>DISTANCE</small>8.4 km
            </div>
            <div>
              <small>ASCENT</small>620 m
            </div>
          </div>
          <div className="copy">
            <p>{doc.summary}</p>
            <button className="paperlink" data-link-url={journal.url} onClick={() => go(journal.url)}>
              Read field notes ↗
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="editorial">
            <div className="kicker">MOTION ARCHIVE / 01</div>
            <h2>
              <i>Ridgeline.</i>
            </h2>
          </div>
          <div className="theater">
            {mediaVisible && movie ? (
              <Screen movie={movie} />
            ) : (
              <img
                src={import.meta.env.BASE_URL + "ridge.svg"}
                alt="Ridgeline film poster"
              />
            )}
            <button
              aria-label={movie?.playing ? "Pause film" : "Play film"}
              onClick={play}
            >
              {movie?.playing ? "Ⅱ" : <Play />}
            </button>
          </div>
          <div className="copy">
            <p>{doc.summary}</p>
            <p>
              Play this study, then use the mini-player’s camera menu to move it
              into the sidebar.
            </p>
          </div>
        </>
      )}
      <footer>
        EDITION 01{" "}
        <button data-link-url={library.url} onClick={() => go(library.url)}>Browse index ↗</button>
      </footer>
    </article>
  );
}

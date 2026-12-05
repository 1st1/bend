import { createRoot } from "react-dom/client";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUpRight,
  Command,
  Layers2,
  PanelsTopLeft,
  MessageCircle,
} from "lucide-react";
import Bend from "./Bend";
import { ReferenceScene } from "./ReferenceScene";
import "./site.css";
import "./browser.css";
const releases = "https://github.com/1st1/bend/releases/latest";
function Brand() {
  return (
    <a className="brand" href="#top" aria-label="Bend home">
      <img src={import.meta.env.BASE_URL + "bend.png"} alt="" />
      Bend
    </a>
  );
}
function Site() {
  return (
    <div id="top">
      <nav className="site-nav">
        <Brand />
        <div>
          <a href="#playground">Playground</a>
          <a href="https://github.com/1st1/bend">
            GitHub <ArrowUpRight size={13} />
          </a>
        </div>
        <a className="nav-download" href={releases}>
          Get Bend <ArrowDownToLine size={14} />
        </a>
      </nav>
      <header className="hero">
        <div className="edition">
          <i /> BEND FOR macOS <span>/</span> INTERACTIVE EDITION
        </div>
        <h1>
          Your browser,
          <br />
          <em>side by side.</em>
        </h1>
        <p>
          Keep the page, the conversation, and the next idea in view.
          <br className="wide" /> A native Mac browser built around the way you
          work.
        </p>
        <div className="hero-actions">
          <a className="primary" href={releases}>
            <ArrowDownToLine size={16} /> Download for Mac
          </a>
          <a className="secondary" href="#playground">
            Try the workspace <ArrowDown size={15} />
          </a>
        </div>
        <small>
          Apple Silicon <span>·</span> macOS 26 or later
        </small>
      </header>
      <Bend />
      <section className="field-guide">
        <div className="kicker">
          THE FIELD GUIDE <b>/</b> 01—03
        </div>
        <h2>
          Less switching.
          <br />
          <i>More seeing.</i>
        </h2>
        <div className="features">
          {[
            [
              PanelsTopLeft,
              "01",
              "A tab can be a workspace.",
              "Split a tab into panes. Move a pane into another tab, or bring two pages together without losing your place.",
            ],
            [
              MessageCircle,
              "02",
              "A conversation with context.",
              "Each tab has its own chat. Ask about the pages in front of you and follow references back to their source.",
            ],
            [
              Command,
              "03",
              "Find your way by feel.",
              "Pin favorites, jump through recent tabs with Control-Tab, and find commands in one keyboard-driven palette.",
            ],
          ].map(([I, num, title, body]) => {
            const Icon = I as typeof Layers2;
            return (
              <article key={String(num)}>
                <div>
                  <Icon size={22} />
                  <small>NOTE {String(num)}</small>
                </div>
                <h3>{String(title)}</h3>
                <p>{String(body)}</p>
              </article>
            );
          })}
        </div>
      </section>
      <footer className="site-footer">
        <Brand />
        <span>Made for the Mac.</span>
        <a href={releases}>Release notes ↗</a>
      </footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  new URLSearchParams(location.search).has("reference") ? (
    <ReferenceScene />
  ) : (
    <Site />
  ),
);

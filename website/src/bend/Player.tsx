import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Video,
  Music2,
  SkipBack,
  SkipForward,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import { film } from "./catalog";
import { ContextMenu } from "../macos/ContextMenu";
import type { Action, Workspace } from "./workspace";
export function useFilm() {
  const [el] = useState(() => {
    const v = document.createElement("video");
    v.src = import.meta.env.BASE_URL + "ridgeline.webm";
    v.preload = "none";
    v.loop = true;
    v.playsInline = true;
    v.muted = true;
    v.setAttribute("aria-label", "Ridgeline — a moving landscape study");
    return v;
  });
  const [clock, setClock] = useState({ time: 0, duration: 0, playing: false });
  const [error, setError] = useState("");
  useEffect(() => {
    const update = () =>
      setClock({
        time: el.currentTime,
        duration: Number.isFinite(el.duration) ? el.duration : 0,
        playing: !el.paused,
      });
    for (const k of ["timeupdate", "loadedmetadata", "pause", "play", "seeked"])
      el.addEventListener(k, update);
    return () => {
      el.pause();
      for (const k of [
        "timeupdate",
        "loadedmetadata",
        "pause",
        "play",
        "seeked",
      ])
        el.removeEventListener(k, update);
    };
  }, [el]);
  const play = () => {
    setError("");
    el.play().catch(() =>
      setError("Playback unavailable. Press play to retry."),
    );
  };
  return {
    el,
    ...clock,
    error,
    play,
    toggle: () => (el.paused ? play() : el.pause()),
    seek: (n: number) => {
      if (clock.duration)
        el.currentTime = Math.max(0, Math.min(n, clock.duration));
    },
  };
}
export type Film = ReturnType<typeof useFilm>;
export function Screen({ movie }: { movie: Film }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!,
      v = movie.el;
    const playing = !v.paused;
    node.append(v);
    if (playing) void v.play().catch(() => {});
    return () => {
      if (v.parentNode === node) node.removeChild(v);
    };
  }, [movie.el]);
  return <div className="screen" ref={ref} />;
}
const time = (n: number) =>
  `${Math.floor(n / 60)}:${String(Math.floor(n) % 60).padStart(2, "0")}`;
export function Player({
  s,
  send,
  movie,
  reveal,
}: {
  s: Workspace;
  send: (a: Action) => void;
  movie: Film;
  reveal: () => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [notice, setNotice] = useState("");
  const bar = (
    <div className="timebar">
      <span>{time(movie.time)}</span>
      <input
        aria-label="Playback position"
        type="range"
        min={0}
        max={movie.duration || 1}
        step="0.05"
        value={movie.time}
        style={{
          backgroundSize: `100% 4px`,
          backgroundImage: `linear-gradient(to right,#ffffffe6 ${movie.duration ? (100 * movie.time) / movie.duration : 0}%,#ffffff1f 0)`,
        }}
        onKeyDown={(e) => {
          if (
            ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"].includes(e.key)
          ) {
            e.preventDefault();
            movie.seek(
              movie.time +
                (["ArrowLeft", "ArrowDown"].includes(e.key) ? -5 : 5),
            );
          }
        }}
        onChange={(e) => movie.seek(+e.target.value)}
      />
      <span>
        {s.inline
          ? "−" + time(Math.max(0, movie.duration - movie.time))
          : time(Math.round(movie.duration))}
      </span>
    </div>
  );
  return (
    <section
      aria-label="Now playing"
      className={`player ${s.inline ? "inline" : ""} ${movie.playing ? "playing" : "paused"}`}
    >
      {s.inline && <Screen movie={movie} />}
      <header>
        <button className="player-title" onClick={reveal}>
          <Music2 size={14} /> Ridgeline
        </button>
        <button
          aria-label="Video options"
          aria-haspopup="menu"
          aria-expanded={!!menu}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: r.left, y: r.bottom + 3 });
          }}
        >
          <Video size={14} />
        </button>
        <button
          aria-label="Dismiss player"
          onClick={() => {
            movie.el.pause();
            send({ type: "dismissPlayer" });
          }}
        >
          <X size={13} />
        </button>
      </header>
      {menu && (
        <ContextMenu
          at={menu}
          label="Video options"
          onClose={() => setMenu(null)}
          entries={[
            {
              label: s.inline ? "Return Video to Tab" : "Move Video to Sidebar",
              run: () => send({ type: "inline" }),
            },
            {
              label: "Pop Out Video",
              disabled: !document.pictureInPictureEnabled,
              run: async () => {
                try {
                  await movie.el.requestPictureInPicture();
                } catch {
                  setNotice("Picture in Picture is unavailable here.");
                }
              },
            },
          ]}
        />
      )}
      {!s.inline && <small>Moving studies · {film.host}</small>}
      {!s.inline && bar}
      <div className="transport">
        <button
          aria-label="Back 10 seconds"
          onClick={() => movie.seek(movie.time - 10)}
        >
          {s.inline ? (
            <>
              <RotateCcw />
              <small aria-hidden="true">10</small>
            </>
          ) : (
            <SkipBack />
          )}
        </button>
        <button
          aria-label={movie.playing ? "Pause" : "Play"}
          onClick={movie.toggle}
        >
          {movie.playing ? (
            <Pause fill="currentColor" />
          ) : (
            <Play fill="currentColor" />
          )}
        </button>
        <button
          aria-label="Forward 10 seconds"
          onClick={() => movie.seek(movie.time + 10)}
        >
          {s.inline ? (
            <>
              <RotateCw />
              <small aria-hidden="true">10</small>
            </>
          ) : (
            <SkipForward />
          )}
        </button>
      </div>
      {s.inline && bar}
      {(notice || movie.error) && (
        <small role="status">{notice || movie.error}</small>
      )}
    </section>
  );
}

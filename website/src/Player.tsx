import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Camera,
  Music2,
  SkipBack,
  SkipForward,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  X,
  PictureInPicture2,
} from "lucide-react";
import { film } from "./catalog";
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
  const [menu, setMenu] = useState(false);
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
        <button aria-label="Video options" onClick={() => setMenu(!menu)}>
          <Camera size={14} />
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
        <div className="video-menu">
          <button
            onClick={() => {
              send({ type: "inline" });
              setMenu(false);
            }}
          >
            <PictureInPicture2 size={15} />
            {s.inline ? "Return Video to Tab" : "Move Video to Sidebar"}
          </button>
          <button
            disabled={!document.pictureInPictureEnabled}
            onClick={async () => {
              setMenu(false);
              try {
                await movie.el.requestPictureInPicture();
              } catch {
                setNotice("Picture in Picture is unavailable here.");
              }
            }}
          >
            Pop Out Video
          </button>
        </div>
      )}
      {!s.inline && <small>Moving studies · {film.host}</small>}
      {!s.inline && bar}
      <div className="transport">
        <button
          aria-label="Back 10 seconds"
          onClick={() => movie.seek(movie.time - 10)}
        >
          {s.inline ? <RotateCcw /> : <SkipBack />}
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
          {s.inline ? <RotateCw /> : <SkipForward />}
        </button>
      </div>
      {s.inline && bar}
      {(notice || movie.error) && (
        <small role="status">{notice || movie.error}</small>
      )}
    </section>
  );
}

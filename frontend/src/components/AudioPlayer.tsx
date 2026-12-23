import { useRef, useState, type CSSProperties } from "react";
import { formatDuration } from "../format";
import { PauseIcon, PlayIcon } from "./Icons";

export function AudioPlayer({ src, title, seconds }: {
  src: string;
  title: string;
  seconds: number | null;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(seconds ?? 0);
  const played = length ? Math.min((time / length) * 100, 100) : 0;

  const toggle = () => {
    const el = audio.current!;
    if (playing) return el.pause();
    document.querySelectorAll("audio").forEach((other) => other !== el && other.pause());
    setFailed(false);
    el.play().catch((cause) => cause.name !== "AbortError" && setFailed(true));
  };

  return (
    <div className="audio">
      <button onClick={toggle} aria-label={`${playing ? "Pause" : "Play"} ${title}`}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div>
        <span className="audio-title">{title}</span>
        <input
          type="range"
          aria-label="Position"
          min={0}
          max={length || 1}
          step="any"
          value={Math.min(time, length || 1)}
          style={{ "--played": `${played}%` } as CSSProperties}
          onChange={(event) => {
            const to = Number(event.target.value);
            audio.current!.currentTime = to;
            setTime(to);
          }}
        />
        <small>
          {failed ? "This can't be played here. Download it instead." : formatDuration(playing || time ? time : length)}
        </small>
      </div>
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setTime(0)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onDurationChange={({ currentTarget: { duration } }) => Number.isFinite(duration) && setLength(duration)}
      />
    </div>
  );
}

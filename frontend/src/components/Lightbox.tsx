import { useEffect, useRef, useState } from "react";
import { downloadUrl, mediaUrl } from "../api";
import { readTopic } from "../topics";
import type { Message } from "../types";
import { BackIcon, CloseIcon, DownloadIcon, ForwardIcon } from "./Icons";
import { Loader } from "./Loader";

const SWIPE_PX = 50;

export function Lightbox({ photos, openId, onOpen, onClose }: {
  photos: Message[];
  openId: number;
  onOpen: (id: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [loaded, setLoaded] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const index = photos.findIndex((m) => m.id === openId);
  const photo = photos[index];
  const previous = photos[index - 1];
  const next = photos[index + 1];

  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => { if (!photo) onClose(); }, [photo, onClose]);
  if (!photo) return null;

  return (
    <dialog
      ref={dialog}
      className="lightbox"
      aria-label="Photo"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onTouchStart={(e) => {
        const { clientX: x, clientY: y } = e.touches[0];
        touch.current = e.touches.length === 1 ? { x, y } : null;
      }}
      onTouchEnd={(e) => {
        const from = touch.current;
        touch.current = null;
        if (!from) return;
        const moved = e.changedTouches[0].clientX - from.x;
        const down = e.changedTouches[0].clientY - from.y;
        if ((window.visualViewport?.scale ?? 1) > 1.01) return; // Moving around a zoomed photo.
        if (down > 2 * SWIPE_PX && down > 2 * Math.abs(moved)) return onClose();
        if (moved > SWIPE_PX && previous) onOpen(previous.id);
        if (moved < -SWIPE_PX && next) onOpen(next.id);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" && previous) onOpen(previous.id);
        if (e.key === "ArrowRight" && next) onOpen(next.id);
      }}
    >
      {loaded !== photo.id && <Loader />}
      <img src={mediaUrl(photo)} onLoad={() => setLoaded(photo.id)} onError={() => setLoaded(photo.id)} alt={readTopic(photo).text || "Photo"} />
      <div className="lightbox-tools">
        <a className="icon-button" href={downloadUrl(photo)} download aria-label="Download"><DownloadIcon /></a>
        <button className="icon-button" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      {previous && <button className="step previous" onClick={() => onOpen(previous.id)} aria-label="Previous photo"><BackIcon /></button>}
      {next && <button className="step next" onClick={() => onOpen(next.id)} aria-label="Next photo"><ForwardIcon /></button>}
    </dialog>
  );
}

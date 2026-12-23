import { useEffect, useRef } from "react";
import { downloadUrl, mediaUrl } from "../api";
import type { Message } from "../types";
import { CloseIcon, DownloadIcon } from "./Icons";

export function Lightbox({ photos, openId, onOpen, onClose }: {
  photos: Message[];
  openId: number;
  onOpen: (id: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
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
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" && previous) onOpen(previous.id);
        if (e.key === "ArrowRight" && next) onOpen(next.id);
      }}
    >
      <img src={mediaUrl(photo)} alt={photo.text || "Photo"} />
      <div className="lightbox-tools">
        <a className="icon-button" href={downloadUrl(photo)} download aria-label="Download"><DownloadIcon /></a>
        <button className="icon-button" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      {previous && <button className="step previous" onClick={() => onOpen(previous.id)} aria-label="Previous photo">‹</button>}
      {next && <button className="step next" onClick={() => onOpen(next.id)} aria-label="Next photo">›</button>}
    </dialog>
  );
}

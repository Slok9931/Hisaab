import { Fragment, useState, type ReactNode } from "react";
import type { Entity } from "../types";

const URL_PATTERN = /(https?:\/\/[^\s<>]+[^\s<>.,!?)\]])/g;

const Link = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>
);

/** Turns web addresses into links. */
export const linkify = (text: string) =>
  text.split(URL_PATTERN).map((part, i) => (i % 2 ? <Link key={i} href={part}>{part}</Link> : part));

function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  if (shown) return <span>{children}</span>;
  return (
    <button className="spoiler" onClick={() => setShown(true)} aria-label="Show hidden text">
      <span aria-hidden="true">{children}</span>
    </button>
  );
}

interface Props {
  text: string;
  entities: Entity[];
  onCommand: (command: string) => void;
  /** Keeps room on the last line for the time, which sits on top of it. */
  reserve?: ReactNode;
}

/** Renders Telegram formatting as React nodes, never as HTML. */
export function RichText({ text, entities, onCommand, reserve }: Props) {
  const wrap = (entity: Entity, raw: string, children: ReactNode) => {
    switch (entity.type) {
      case "bold": return <strong>{children}</strong>;
      case "italic": return <em>{children}</em>;
      case "underline": return <u>{children}</u>;
      case "strike": return <s>{children}</s>;
      case "code": return <code>{children}</code>;
      case "pre": return <pre>{children}</pre>;
      case "quote": return <blockquote>{children}</blockquote>;
      case "spoiler": return <Spoiler>{children}</Spoiler>;
      case "email": return <Link href={`mailto:${raw}`}>{children}</Link>;
      case "command":
        return <button className="command" onClick={() => onCommand(raw)}>{children}</button>;
      case "link": {
        const url = entity.url ?? raw;
        return <Link href={/^[a-z]+:/i.test(url) ? url : `https://${url}`}>{children}</Link>;
      }
      default: return children;
    }
  };

  const render = (start: number, end: number, inside: Entity[], plain: boolean): ReactNode[] => {
    const nodes: ReactNode[] = [];
    const add = (part: string) => part && nodes.push(plain ? part : linkify(part));
    let at = start;
    inside.forEach((entity, i) => {
      if (entity.offset < at || entity.offset >= end) return; // Already drawn inside another.
      const stop = Math.min(entity.offset + entity.length, end);
      const nested = inside.slice(i + 1).filter((e) => e.offset < stop);
      const noLinks = plain || ["link", "email", "code", "pre", "command"].includes(entity.type);
      add(text.slice(at, entity.offset));
      nodes.push(
        wrap(entity, text.slice(entity.offset, stop), render(entity.offset, stop, nested, noLinks)),
      );
      at = stop;
    });
    add(text.slice(at, end));
    return nodes.map((node, i) => <Fragment key={i}>{node}</Fragment>);
  };

  const ordered = [...entities].sort((a, b) => a.offset - b.offset || b.length - a.length);
  return <div className="text">{render(0, text.length, ordered, false)}{reserve}</div>;
}

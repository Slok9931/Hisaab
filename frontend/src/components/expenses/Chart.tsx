import type { EChartsCoreOption, EChartsType } from "echarts/core";
import { useEffect, useRef } from "react";

/** The colour a token has in the current theme, such as "accent" or "c-blue". */
export type Colours = (token: string) => string;

interface Props {
  /** Must stay the same function while the data does. */
  build: (colour: Colours) => EChartsCoreOption;
  /** What the chart says, for people who can't see it. */
  label: string;
  className?: string;
  /** Called with the index of the bar or slice. */
  onPick?: (index: number) => void;
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Draws with ECharts, in the colours of the theme. */
export function Chart({ build, label, className = "", onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);
  const draw = useRef(() => {});
  const pick = useRef(onPick);
  pick.current = onPick;

  draw.current = () => {
    if (!chart.current || !box.current) return;
    const probe = document.createElement("i");
    box.current.append(probe);
    const colour: Colours = (token) => {
      probe.style.color = `var(--${token})`;
      return getComputedStyle(probe).color;
    };
    const option = build(colour);
    probe.remove();
    chart.current.setOption({ animation: !reduced(), animationDuration: 450, animationDurationUpdate: 300, ...option }, { notMerge: true });
  };

  useEffect(() => {
    let gone = false;
    const redraw = () => draw.current();
    const themes = new MutationObserver(redraw);
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const sizes = new ResizeObserver(() => chart.current?.resize());
    void import("./charts").then(({ init }) => {
      if (gone || !box.current) return;
      chart.current = init(box.current);
      chart.current.on("click", ({ dataIndex }) => pick.current?.(dataIndex as number));
      redraw();
      sizes.observe(box.current);
      themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      dark.addEventListener("change", redraw);
      void document.fonts.ready.then(redraw);
    }, () => undefined); // Offline: the numbers around it still show.
    return () => {
      gone = true;
      themes.disconnect();
      sizes.disconnect();
      dark.removeEventListener("change", redraw);
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);
  useEffect(() => draw.current(), [build]);

  return <div ref={box} className={`chart ${className}`} role="img" aria-label={label} />;
}

const FONT = '"Inter Variable", system-ui, sans-serif';
export const textStyle = (color: string, fontSize = 12) => ({ color, fontSize, fontFamily: FONT });

/** Built from elements, not from text, so that a name can never become part of the page's code. */
export function tip(title: string, rows: { value: string; name?: string; colour?: string }[]) {
  const box = document.createElement("div");
  const add = (parent: HTMLElement, tag: string, text = "") => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  add(box, "small", title);
  for (const { value, name, colour } of rows) {
    const row = add(box, "p");
    if (colour) add(row, "i").style.background = colour;
    add(row, "strong", value);
    if (name) add(row, "span", name);
  }
  return box;
}
export const tooltip = (colour: Colours) => ({
  className: "chart-tip", confine: true, padding: 0, borderWidth: 0,
  backgroundColor: colour("surface"), transitionDuration: 0.1,
});

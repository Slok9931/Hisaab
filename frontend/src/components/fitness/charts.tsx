import { useCallback } from "react";
import { number } from "../../fitness";
import { dayName, toDate } from "../../tasks";
import { Chart, textStyle, tip, tooltip, type Colours } from "../expenses/Chart";

export interface Point {
  day: string;
  value: number | null;
  /** In words, if the number alone doesn't say it all. */
  text?: string;
  /** For the line over the bars. */
  second?: number | null;
}
/** A line over the bars, with its own scale on the right. */
export interface Line {
  /** What the bars and the line are. */
  bars: string;
  name: string;
  unit: string;
  colour: string;
}
export const PROTEIN: Line = { bars: "Calories", name: "Protein", unit: "g", colour: "c-blue" };
interface Props {
  /** Must stay the same list while it means the same. */
  points: Point[];
  unit: string;
  label: string;
  goal?: number | null;
  colour?: string;
}

const shortDay = (day: string) => toDate(day).toLocaleDateString([], { day: "numeric", month: "short" });
const words = ({ value, text }: Point, unit: string) => text ?? `${number(value!)} ${unit}`;
const describe = (label: string, points: Point[], unit: string) => {
  const known = points.filter((p) => p.value !== null);
  return known.length ? `${label}: from ${words(known[0], unit)} on ${shortDay(known[0].day)} to ${words(known.at(-1)!, unit)} on ${shortDay(known.at(-1)!.day)}` : label;
};
const goalLine = (colour: Colours, goal?: number | null) => goal ? {
  silent: true, symbol: "none", data: [{ yAxis: goal }], lineStyle: { color: colour("muted"), type: "dashed", width: 1.5 },
  label: { ...textStyle(colour("muted"), 11.5), position: "insideStartTop", formatter: "Goal" },
} : undefined;
const grid = { left: 4, right: 14, top: 18, bottom: 2, outerBoundsMode: "same", outerBoundsContain: "axisLabel" };

/** How something changes. The days are as far apart as they really were. */
export function Trend({ points, unit, label, goal, colour: token = "accent" }: Props) {
  const build = useCallback((colour: Colours) => ({
    grid,
    xAxis: {
      type: "time", axisTick: { show: false }, axisLine: { lineStyle: { color: colour("line") } }, splitLine: { show: false }, splitNumber: 4, minInterval: 864e5,
      axisLabel: { ...textStyle(colour("muted")), hideOverlap: true, formatter: (at: number) => new Date(at).toLocaleDateString([], { day: "numeric", month: "short" }) },
    },
    yAxis: { type: "value", scale: true, splitNumber: 3, minInterval: 1, splitLine: { lineStyle: { color: colour("line") } }, axisLabel: textStyle(colour("muted")) },
    tooltip: {
      ...tooltip(colour), trigger: "axis", axisPointer: { type: "line", lineStyle: { color: colour("muted"), type: "solid", width: 1 } },
      formatter: ([{ dataIndex }]: { dataIndex: number }[]) => tip(dayName(points[dataIndex].day), [{ value: words(points[dataIndex], unit), colour: colour(token) }]),
    },
    series: [{
      type: "line", symbol: "circle", symbolSize: 8, showSymbol: points.length < 25, data: points.map((p) => [toDate(p.day).getTime(), p.value]),
      lineStyle: { width: 2.5, color: colour(token) }, itemStyle: { color: colour(token), borderColor: colour("surface"), borderWidth: 2 },
      areaStyle: { color: colour(token), opacity: 0.1, origin: "start" }, markLine: goalLine(colour, goal),
    }],
  }), [points, unit, goal, token]);
  return <Chart className="bar-chart" build={build} label={describe(label, points, unit)} />;
}

/** One bar for each day or week. */
export function Bars({ points, unit, label, goal, colour: token = "accent", title = dayName, onPick, line }: Props & {
  /** Must stay the same object. */
  line?: Line;
  title?: (day: string) => string;
  onPick?: (day: string) => void;
}) {
  const build = useCallback((colour: Colours) => ({
    grid: { ...grid, right: 4 },
    xAxis: {
      type: "category", data: points.map((p) => p.day), axisTick: { show: false }, axisLine: { lineStyle: { color: colour("line") } },
      axisLabel: { ...textStyle(colour("muted")), hideOverlap: true, formatter: shortDay },
    },
    yAxis: [{
      type: "value", splitNumber: 3, minInterval: 1, splitLine: { lineStyle: { color: colour("line") } }, axisLabel: textStyle(colour("muted")),
      max: goal ? (range: { max: number }) => (goal > range.max ? Math.ceil(goal / 500) * 500 : null) : undefined,
    }, ...(line ? [{ type: "value", minInterval: 1, alignTicks: true, splitLine: { show: false }, axisLabel: textStyle(colour("muted")) }] : [])],
    tooltip: {
      ...tooltip(colour), trigger: "axis", axisPointer: { type: "none" },
      formatter: ([{ dataIndex }]: { dataIndex: number }[]) => {
        const point = points[dataIndex];
        const rows = point.value === null ? [{ value: "Nothing noted" }]
          : !line ? [{ value: words(point, unit), colour: colour(token) }]
          : [{ value: `${number(point.value, 0)} ${unit}`, name: line.bars, colour: colour(token) }, { value: `${number(point.second ?? 0, 0)} ${line.unit}`, name: line.name, colour: colour(line.colour) }];
        return tip(title(point.day), rows);
      },
    },
    series: [{
      type: "bar", barMaxWidth: 26, barCategoryGap: "28%", cursor: onPick ? "pointer" : "default",
      data: points.map((p) => p.value), itemStyle: { color: colour(token), borderRadius: [4, 4, 0, 0] }, markLine: goalLine(colour, goal),
    }, ...(line ? [{
      type: "line", yAxisIndex: 1, symbol: "circle", symbolSize: points.length > 20 ? 6 : 7, showSymbol: true, showAllSymbol: true, // Else crowded days get none.
      cursor: onPick ? "pointer" : "default",
      data: points.map((p) => p.second ?? null), lineStyle: { width: 2.5, color: colour(line.colour) },
      itemStyle: { color: colour(line.colour), borderColor: colour("surface"), borderWidth: 1.5 },
    }] : [])],
  }), [points, unit, goal, token, title, onPick, line]);
  const chart = <Chart className="bar-chart" build={build} onPick={onPick && ((i) => onPick(points[i].day))} label={describe(label, points, unit)} />;
  if (!line) return chart;
  return (
    <div>
      {chart}
      <div className="legend">
        <span><i className="block" style={{ background: `var(--${token})` }} />{line.bars} ({unit})</span>
        <span><i style={{ borderColor: `var(--${line.colour})` }} />{line.name} ({line.unit})</span>
      </div>
    </div>
  );
}

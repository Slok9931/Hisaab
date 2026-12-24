import { useCallback, useMemo, type ReactNode } from "react";
import {
  ALL, byCategory, daysIn, findCategory, freshTrend, money, monthName, moveMonth, perMonth, runningTotal, spentIn, sum,
  thisMonth, titleOf, totalSpent,
} from "../../expenses";
import { dayName, toDate, today } from "../../tasks";
import type { Book, Entry, MonthTotal, Rule } from "../../types";
import { ForwardIcon, PieIcon, RepeatIcon, TargetIcon, TrendIcon, WalletIcon } from "../Icons";
import { CategoryIcon } from "./CategoryIcon";
import { Chart, textStyle, tip, tooltip, type Colours } from "./Chart";
import { EntryRow } from "./EntryRow";
import { Meter } from "./Meter";

const SLICES = 5;
const RECENT = 5;
const COMING = 4;

function Card({ title, icon, more, className = "", children }: {
  title: string;
  icon: ReactNode;
  more?: { label: string; go: () => void };
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`money-card ${className}`}>
      <header><h2>{icon}{title}</h2>{more && <button onClick={more.go}>{more.label}<ForwardIcon /></button>}</header>
      {children}
    </section>
  );
}

/** Spending as it adds up over the month, against the month before. */
function MonthLine({ book }: { book: Book }) {
  const { month, currency, entries, previous, budgets } = book;
  const spent = useMemo(() => spentIn(entries), [entries]);
  const days = daysIn(month);
  const current = month === thisMonth();
  const until = current ? Number(today().slice(8)) : days;
  const before = moveMonth(month, -1);
  const build = useCallback((colour: Colours) => {
    const now = runningTotal(spent, days).map((v, i) => (i < until ? v / 100 : null));
    const then = runningTotal(previous, daysIn(before)).map((v) => v / 100);
    const budget = budgets[ALL];
    const full = (value: number) => money(Math.round(value * 100), currency);
    const line = { type: "line", symbol: "circle", symbolSize: 8, showSymbol: false, lineStyle: { width: 2 } };
    const label = Array.from({ length: Math.max(days, then.length) }, (_, i) => String(i + 1));
    return {
      grid: { left: 4, right: 14, top: budget ? 24 : 14, bottom: 2, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: {
        type: "category", data: label, boundaryGap: false, axisTick: { show: false }, axisLine: { lineStyle: { color: colour("line") } },
        axisLabel: { ...textStyle(colour("muted")), interval: (i: number) => i === 0 || (i + 1) % 5 === 0 },
      },
      yAxis: {
        type: "value", splitNumber: 3, splitLine: { lineStyle: { color: colour("line") } },
        max: budget ? (range: { max: number }) => (budget / 100 < range.max * 2.5 ? Math.max(range.max, budget / 100) : null) : undefined,
        axisLabel: { ...textStyle(colour("muted")), formatter: (v: number) => money(v * 100, currency, "short"), showMaxLabel: false },
      },
      tooltip: {
        ...tooltip(colour), trigger: "axis", axisPointer: { type: "line", lineStyle: { color: colour("muted"), type: "solid", width: 1 } },
        formatter: (points: { dataIndex: number }[]) => {
          const i = points[0].dataIndex;
          return tip(`By day ${i + 1}`, [
            ...(now[i] != null ? [{ value: full(now[i]), name: monthName(month), colour: colour("accent") }] : []),
            ...(then[i] !== undefined ? [{ value: full(then[i]), name: monthName(before), colour: colour("muted") }] : []),
          ]);
        },
      },
      series: [
        { ...line, name: "before", data: then, z: 2, itemStyle: { color: colour("muted") }, lineStyle: { width: 2, type: [4, 4], color: colour("muted"), opacity: 0.7 } },
        {
          ...line, name: "now", data: now, z: 3, itemStyle: { color: colour("accent"), borderColor: colour("surface"), borderWidth: 2 },
          lineStyle: { width: 2.5, color: colour("accent") }, areaStyle: { color: colour("accent"), opacity: 0.1 },
          markLine: budget ? {
            silent: true, symbol: "none", data: [{ yAxis: budget / 100 }], lineStyle: { color: colour("danger"), type: "solid", width: 1 },
            label: { ...textStyle(colour("danger"), 11.5), position: "insideStartTop", formatter: "Budget" },
          } : undefined,
        },
      ],
    };
  }, [spent, previous, budgets, currency, days, until, month, before]);
  return (
    <>
      <Chart className="line-chart" build={build}
        label={`Spending adding up to ${money(sum(spent), currency)} in ${monthName(month)}, against ${money(sum(previous), currency)} in all of ${monthName(before)}`} />
      <p className="legend"><span><i className="now" />{monthName(month)}</span><span><i className="before" />{monthName(before)}</span></p>
    </>
  );
}

function Donut({ book, onCategory }: { book: Book; onCategory: (id: string) => void }) {
  const { currency, categories, entries } = book;
  const totals = useMemo(() => byCategory(spentIn(entries)), [entries]);
  const total = sum(totals);
  const slices = useMemo(() => {
    const top = totals.filter((t) => t.category !== "other").slice(0, SLICES);
    const rest = total - sum(top);
    return [
      ...top.map((t) => ({ id: t.category, name: findCategory(categories, t.category).name, colour: `c-${findCategory(categories, t.category).colour}`, amount: t.amount })),
      ...(rest > 0 ? [{ id: null, name: "Everything else", colour: "c-grey", amount: rest }] : []),
    ];
  }, [totals, total, categories]);
  const share = (amount: number) => `${Math.round((amount / total) * 100)}%`;
  const build = useCallback((colour: Colours) => ({
    tooltip: {
      ...tooltip(colour), trigger: "item",
      formatter: ({ dataIndex }: { dataIndex: number }) =>
        tip(slices[dataIndex].name, [{ value: money(slices[dataIndex].amount, currency), name: share(slices[dataIndex].amount), colour: colour(slices[dataIndex].colour) }]),
    },
    series: [{
      type: "pie", radius: ["68%", "96%"], label: { show: false }, startAngle: 90, minAngle: 4, emphasis: { scaleSize: 3 },
      itemStyle: { borderRadius: 5, borderWidth: 2, borderColor: colour("surface") },
      data: slices.map((s) => ({ value: s.amount, name: s.name, itemStyle: { color: colour(s.colour) } })),
    }],
  }), [slices, currency, total]);
  const before = new Map<string, number>();
  for (const p of book.previous) before.set(p.category, (before.get(p.category) ?? 0) + p.amount);

  return (
    <div className="by-category">
      <div className="donut">
        <Chart build={build} onPick={(i) => slices[i].id && onCategory(slices[i].id)} label={`Spending by category: ${slices.map((s) => `${s.name} ${share(s.amount)}`).join(", ")}`} />
        <p><strong>{money(total, currency, total >= 10_000_000 ? "short" : "full")}</strong><small>spent</small></p>
      </div>
      <ul>
        {totals.map(({ category: id, amount }) => {
          const category = findCategory(categories, id);
          return (
            <li key={id}>
              <button onClick={() => onCategory(id)}>
                <CategoryIcon category={category} />
                <span><strong>{category.name}</strong><i className={`c-${category.colour}`}><b style={{ width: `${(amount / totals[0].amount) * 100}%` }} /></i></span>
                <span className="share">{money(amount, currency)}<small>{share(amount)}</small></span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Twelve months. Press one to go there. */
export function MonthBars({ trend, month, currency, colour: token = "accent", measure, onMonth }: {
  trend: MonthTotal[];
  month: string;
  currency: string;
  colour?: string;
  measure?: (total: MonthTotal) => number;
  onMonth: (month: string) => void;
}) {
  const build = useCallback((colour: Colours) => {
    const values = trend.map((t) => (measure ?? totalSpent)(t));
    return {
      grid: { left: 4, right: 4, top: 12, bottom: 2, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: {
        type: "category", data: trend.map((t) => t.month), axisTick: { show: false }, axisLine: { lineStyle: { color: colour("line") } },
        axisLabel: { ...textStyle(colour("muted")), hideOverlap: true, formatter: (m: string) => monthName(m, "short") },
      },
      yAxis: {
        type: "value", splitNumber: 3, splitLine: { lineStyle: { color: colour("line") } },
        axisLabel: { ...textStyle(colour("muted")), formatter: (v: number) => money(v * 100, currency, "short") },
      },
      tooltip: {
        ...tooltip(colour), trigger: "axis", axisPointer: { type: "none" },
        formatter: ([{ dataIndex: i }]: { dataIndex: number }[]) => tip(monthName(trend[i].month), [
          { value: money(values[i], currency), name: "spent", colour: colour(token) },
          ...(!measure && trend[i].income ? [{ value: money(trend[i].income, currency), name: "income" }] : []),
        ]),
      },
      series: [{
        type: "bar", barMaxWidth: 26, barCategoryGap: "32%", cursor: "pointer",
        data: values.map((v, i) => ({ value: v / 100, itemStyle: { color: colour(token), opacity: trend[i].month === month ? 1 : 0.38, borderRadius: [4, 4, 0, 0] } })),
      }],
    };
  }, [trend, month, currency, token, measure]);
  return (
    <Chart className="bar-chart" build={build} onPick={(i) => onMonth(trend[i].month)}
      label={`Spending by month: ${trend.map((t) => `${monthName(t.month)} ${money((measure ?? totalSpent)(t), currency)}`).join(", ")}`} />
  );
}

/** Short enough for a small box: without the hundredths, and "₹12.3L" when it is very much. */
const brief = (amount: number, currency: string) =>
  amount >= 100_000_000 ? money(amount, currency, "short") : money(Math.round(amount / 100) * 100, currency);

/** The month at a glance. */
export function Overview({ book, onEntry, onRule, onCategory, onMonth, onView }: {
  book: Book;
  onEntry: (entry: Entry) => void;
  onRule: (rule: Rule) => void;
  onCategory: (id: string) => void;
  onMonth: (month: string) => void;
  onView: (view: "entries" | "budgets" | "repeating") => void;
}) {
  const { currency, entries, month, categories } = book;
  const spent = sum(spentIn(entries));
  const income = sum(entries.filter((e) => e.kind === "income"));
  const current = month === thisMonth();
  const days = daysIn(month);
  const passed = current ? Number(today().slice(8)) : days;
  const before = moveMonth(month, -1);
  const samePoint = sum(book.previous.filter((p) => !current || Number(p.day.slice(8)) <= passed));
  const difference = spent - samePoint;
  const budget = book.budgets[ALL];
  const trend = useMemo(() => freshTrend(book), [book]);
  const shownTrend = trend.filter((t) => t.income || totalSpent(t)).length > 1;
  const coming = current ? book.rules.slice(0, COMING) : [];

  return (
    <div className="money-grid">
      <div>
        <Card className="summary" title={`Spent in ${monthName(month)}`} icon={<WalletIcon />}>
          <p className="hero">{money(spent, currency)}</p>
          {samePoint > 0 && (
            <p className="compare">
              {difference === 0 ? "The same as" : <><b className={difference > 0 ? "more" : "less"}>{difference > 0 ? "↑" : "↓"} {money(Math.abs(difference), currency)}</b> {difference > 0 ? "more" : "less"} than</>}
              {current ? ` by ${toDate(`${before}-${String(Math.min(passed, daysIn(before))).padStart(2, "0")}`).toLocaleDateString([], { day: "numeric", month: "short" })}` : ` in ${monthName(before)}`}
            </p>
          )}
          <dl>
            <div><dt>Income</dt><dd>{brief(income, currency)}</dd></div>
            <div><dt>{income >= spent ? "Left over" : "Overspent"}</dt><dd className={income > 0 && income < spent ? "over" : ""}>{income ? brief(Math.abs(income - spent), currency) : "–"}</dd></div>
            <div><dt>A day</dt><dd>{brief(spent / passed, currency)}</dd></div>
          </dl>
          <MonthLine book={book} />
        </Card>

        {spent > 0 && (
          <Card className="categories" title="Where it went" icon={<PieIcon />}><Donut book={book} onCategory={onCategory} /></Card>
        )}

        {shownTrend && (
          <Card className="trend" title="The last 12 months" icon={<TrendIcon />}><MonthBars trend={trend} month={month} currency={currency} onMonth={onMonth} /></Card>
        )}
      </div>
      <div>
        <Card className="budget" title="Budget" icon={<TargetIcon />} more={{ label: "All budgets", go: () => onView("budgets") }}>
          {budget
            ? <Meter spent={spent} budget={budget} currency={currency} daysLeft={current ? days - passed + 1 : 0} />
            : <p className="money-empty">Decide how much to spend in a month, and see what is left. <button className="pill" onClick={() => onView("budgets")}>Set a budget</button></p>}
        </Card>

        {coming.length > 0 && (
          <Card className="coming" title="Coming up" icon={<RepeatIcon />} more={{ label: "All", go: () => onView("repeating") }}>
            <ul className="entries">
              {coming.map((rule) => (
                <li key={rule.id}>
                  <button className="entry" onClick={() => onRule(rule)}>
                    <CategoryIcon category={findCategory(categories, rule.category)} />
                    <span className="entry-text"><strong>{titleOf(rule, categories)}</strong><small>{dayName(rule.day)}</small></span>
                    <span className={`entry-amount ${rule.kind}`}>{rule.kind === "income" && "+"}{money(rule.amount, currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="card-note">{money(perMonth(book.rules.filter((r) => r.kind === "expense")), currency)} a month in all</p>
          </Card>
        )}

        {entries.length > 0 && (
          <Card className="recent" title="Latest" icon={<WalletIcon />} more={{ label: "All entries", go: () => onView("entries") }}>
            <ul className="entries">{entries.slice(0, RECENT).map((e) => <EntryRow key={e.id} entry={e} book={book} showDay onOpen={onEntry} />)}</ul>
          </Card>
        )}
      </div>
    </div>
  );
}

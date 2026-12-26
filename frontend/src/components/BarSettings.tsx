import { FEWEST, MOST, resetBar, setBar, useBar, type Page } from "../bar";
import { DownIcon, MinusIcon, PlusIcon, UndoIcon } from "./Icons";
import { PAGES } from "./Sidebar";

/** Which pages the bar at the bottom of phones has. The bar itself is on screen, and follows at once. */
export function BarSettings() {
  const { pages, usual } = useBar();
  const full = pages.length >= MOST;
  const inBar = pages.map((page) => PAGES.find((item) => item.page === page)!);
  const others = PAGES.filter((item) => !pages.includes(item.page));

  const move = (page: Page, by: number) => {
    const next = pages.filter((p) => p !== page);
    next.splice(pages.indexOf(page) + by, 0, page);
    setBar(next);
  };

  return (
    <>
      <h3>In the bar <span>{pages.length} of {MOST}</span></h3>
      <ul className="bar-pages">
        {inBar.map(({ page, short, icon }, i) => (
          <li key={page}>
            {icon}<strong>{short}</strong>
            <button className="icon-button bar-up" aria-label={`Move ${short} earlier`} disabled={i === 0} onClick={() => move(page, -1)}><DownIcon /></button>
            <button className="icon-button" aria-label={`Move ${short} later`} disabled={i === inBar.length - 1} onClick={() => move(page, 1)}><DownIcon /></button>
            <button className="icon-button bar-out" aria-label={`Put ${short} under More`} disabled={pages.length <= FEWEST} onClick={() => setBar(pages.filter((p) => p !== page))}><MinusIcon /></button>
          </li>
        ))}
      </ul>
      <h3>Under More</h3>
      {full && <p className="bar-hint">The bar is full. Take a page out to make room for another.</p>}
      <ul className="bar-pages">
        {others.map(({ page, short, icon }) => (
          <li key={page}>
            {icon}<strong>{short}</strong>
            <button className="icon-button bar-in" aria-label={`Put ${short} in the bar`} disabled={full} onClick={() => setBar([...pages, page])}><PlusIcon /></button>
          </li>
        ))}
      </ul>
      {!usual && <button className="pill bar-reset" onClick={resetBar}><UndoIcon /> Back to the usual</button>}
    </>
  );
}

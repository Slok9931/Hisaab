import { useState } from "react";
import { ALL, amountText, daysIn, money, readAmount, spentIn, sum, symbolOf, thisMonth } from "../../expenses";
import { today } from "../../tasks";
import type { Book } from "../../types";
import { EditIcon, PlusIcon, TargetIcon, WalletIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { CategoryIcon } from "../ui/CategoryIcon";
import { Split } from "../ui/Columns";
import { Meter } from "./Meter";

type Save = (category: string, amount: number | null) => void;

function BudgetForm({ name, start, usual, currency, onSave }: {
  name: string;
  start?: number;
  /** What was spent in a month lately. */
  usual: number;
  currency: string;
  onSave: (amount: number | null) => void;
}) {
  const [text, setText] = useState(start ? amountText(start) : "");
  const amount = readAmount(text);
  return (
    <form className="picker budget-form" onSubmit={(e) => { e.preventDefault(); if (amount) onSave(amount); }}>
      <h2>{name}</h2>
      <label className="amount"><span aria-hidden="true">{symbolOf(currency)}</span>
        <input value={text} data-focus autoFocus inputMode="decimal" placeholder="0" aria-label="Budget for a month" maxLength={14}
          style={{ width: `${Math.max(text.length, 1) + 0.6}ch` }} onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ""))} />
      </label>
      <p className="picker-note">for each month</p>
      {usual > 0 && <button type="button" className="choice" onClick={() => setText(amountText(usual))}>You usually spend {money(usual, currency)}</button>}
      <button type="submit" className="primary-button" disabled={!amount}>Set budget</button>
      {start && <button type="button" className="remove-budget" onClick={() => onSave(null)}>Remove budget</button>}
    </form>
  );
}

function BudgetButton({ label, className, form, onSave, children }: {
  label: string;
  className: string;
  form: Omit<Parameters<typeof BudgetForm>[0], "onSave">;
  onSave: (amount: number | null) => void;
  children: React.ReactNode;
}) {
  const popover = usePopover();
  return (
    <>
      <button className={className} aria-label={label} {...popover.trigger}>{children}</button>
      {popover.anchor && (
        <Popover anchor={popover.anchor} label={label} onClose={popover.close}>
          <BudgetForm {...form} onSave={(amount) => { popover.close(); onSave(amount); }} />
        </Popover>
      )}
    </>
  );
}

export function Budgets({ book, roomy, onSave }: { book: Book; roomy: boolean; onSave: Save }) {
  const { budgets, currency, month } = book;
  const spent = spentIn(book.entries);
  const daysLeft = month === thisMonth() ? daysIn(month) - Number(today().slice(8)) + 1 : 0;
  const categories = book.categories.filter((c) => c.kind === "expense");
  /** The average of the last 3 months with any spending, before this one. */
  const usual = (id: string) => {
    const before = book.trend.slice(0, -1).filter((t) => Object.keys(t.spent).length).slice(-3);
    const all = before.map((t) => (id === ALL ? Object.values(t.spent).reduce((a, b) => a + b, 0) : t.spent[id] ?? 0));
    const average = all.reduce((a, b) => a + b, 0) / Math.max(all.length, 1);
    return Math.ceil(average / 10_000) * 10_000;
  };
  const formOf = (id: string, name: string) => ({ name, start: budgets[id], usual: usual(id), currency });
  const inUse = categories.filter((c) => budgets[c.id]);
  const spentOn = (id: string) => sum(spent.filter((e) => e.category === id));
  const open = categories.filter((c) => !budgets[c.id]);
  const planned = inUse.reduce((total, c) => total + budgets[c.id], 0);

  /** Where a budget would help most comes first. */
  const without = roomy && open.length > 0 && (
    <section className="money-card">
      <header><h2><WalletIcon />Without a budget</h2></header>
      <ul className="entries">
        {[...open].sort((a, b) => spentOn(b.id) - spentOn(a.id)).map((c) => (
          <li key={c.id}>
            <BudgetButton className="entry" label={`Set a budget for ${c.name}`} form={formOf(c.id, c.name)} onSave={(a) => onSave(c.id, a)}>
              <CategoryIcon category={c} />
              <span className="entry-text"><strong>{c.name}</strong><small>{spentOn(c.id) ? `${money(spentOn(c.id), currency)} spent` : "Nothing spent"}</small></span>
              <PlusIcon />
            </BudgetButton>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <Split side={without}>
      <section className="money-card">
        <header>
          <h2><TargetIcon />Everything together</h2>
          {budgets[ALL] && <BudgetButton className="icon-button" label="Change the budget for everything" form={formOf(ALL, "Everything together")} onSave={(a) => onSave(ALL, a)}><EditIcon /></BudgetButton>}
        </header>
        {budgets[ALL] ? <Meter spent={sum(spent)} budget={budgets[ALL]} currency={currency} daysLeft={daysLeft} /> : (
          <div className="money-empty">Your limit for a whole month.
            <BudgetButton className="pill" label="Set a budget for everything" form={formOf(ALL, "Everything together")} onSave={(a) => onSave(ALL, a)}>Set a budget</BudgetButton>
          </div>
        )}
        {budgets[ALL] && planned > budgets[ALL] && <p className="card-note">Your categories add up to {money(planned, currency)}, which is more than this.</p>}
      </section>
      {inUse.length > 0 && (
        <ul className="budget-cards">
          {inUse.map((c) => (
            <li key={c.id} className="money-card">
              <header>
                <h2><CategoryIcon category={c} />{c.name}</h2>
                <BudgetButton className="icon-button" label={`Change the budget for ${c.name}`} form={formOf(c.id, c.name)} onSave={(a) => onSave(c.id, a)}><EditIcon /></BudgetButton>
              </header>
              <Meter spent={spentOn(c.id)} budget={budgets[c.id]} currency={currency} daysLeft={daysLeft} />
            </li>
          ))}
        </ul>
      )}
      {!roomy && open.length > 0 && (
        <>
          <h2 className="money-heading">Add a budget for</h2>
          <div className="budget-more">
            {open.map((c) => (
              <BudgetButton key={c.id} className="choice" label={`Set a budget for ${c.name}`} form={formOf(c.id, c.name)} onSave={(a) => onSave(c.id, a)}>
                <CategoryIcon category={c} />{c.name}<PlusIcon />
              </BudgetButton>
            ))}
          </div>
        </>
      )}
    </Split>
  );
}

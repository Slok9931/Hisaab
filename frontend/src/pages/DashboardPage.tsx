import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import { FitnessCard, HabitsCard, JobsCard, MoneyCard, NewsCard } from "../components/dashboard/cards";
import { Planner, tasksAfter } from "../components/dashboard/Planner";
import { ReviewCard } from "../components/dashboard/ReviewCard";
import { QuickAdd, type Adding } from "../components/dashboard/QuickAdd";
import { ChatIcon, CloseIcon, DoneIcon, ForwardIcon, PlusIcon, RetryIcon, SettingsIcon, UndoIcon } from "../components/Icons";
import { Sheet } from "../components/Popover";
import type { TaskActions } from "../components/tasks/TaskRow";
import { Banner } from "../components/ui/Banner";
import { isPhone } from "../device";
import { budgetWarning, money, monthName, thisMonth } from "../expenses";
import { isUsed } from "../fitness";
import { useBot } from "../hooks/useBot";
import { useExpenses } from "../hooks/useExpenses";
import { useFitness } from "../hooks/useFitness";
import { useHabits } from "../hooks/useHabits";
import { useJobs } from "../hooks/useJobs";
import { useNews } from "../hooks/useNews";
import { useRemoveTask } from "../hooks/useRemoveTask";
import { useReview } from "../hooks/useReview";
import { useRoomy } from "../hooks/useRoomy";
import { useTasks } from "../hooks/useTasks";
import { clearNotifications } from "../push";
import { isFresh, latestWeek } from "../review";
import { addDays, byUrgency, dayInSentence, today } from "../tasks";
import type { User } from "../types";

const TOAST_MS = 6000;
/** With as many tasks coming up, they can fill the room that is left in their column. */
const PLENTY = 5;
/** From here on, three columns fit next to each other. */
const WIDE_PX = 1380;

function greeting() {
  const hour = new Date().getHours();
  return hour >= 4 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";
}

const Waiting = ({ name }: { name: string }) => <div className="skeleton" role="status" aria-label={`Loading your ${name}`}><i /><i /><i /></div>;

/** Everything at a glance. The pages themselves have the rest. */
export function DashboardPage({ user, unread, connect }: {
  user: User;
  unread: boolean;
  /** Whether Telegram isn't connected yet. */
  connect: boolean;
}) {
  const tasks = useTasks();
  const expenses = useExpenses(thisMonth());
  const applications = useJobs();
  const habits = useHabits();
  const fitness = useFitness();
  const news = useNews();
  const [back, setBack] = useState(0);
  const review = useReview(addDays(latestWeek(), -7 * back));
  const { name: bot } = useBot();
  const { change } = tasks;
  const { book } = expenses;
  const { jobs } = applications;

  const [day, setDay] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const phone = isPhone();
  const scroll = useRef<HTMLDivElement>(null);
  const roomy = useRoomy(scroll);
  const wide = useRoomy(scroll, WIDE_PX);
  const removeTask = useRemoveTask(tasks.remove);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const list = useMemo(() => tasks.list && { ...tasks.list, tasks: [...tasks.list.tasks].sort(byUrgency) }, [tasks.list]);
  const now = today();
  const chosen = day && day > now ? day : now; // Yesterday's choice is over.

  const actions = useMemo<TaskActions>(() => ({
    open: (task) => { location.hash = `tasks/${task.id}`; },
    change: (task, fields) => {
      if (fields.done) {
        setToast({ text: "Task completed", undo: () => void change(task.id, { done: false }) });
        void clearNotifications(`task-${task.id}`);
      }
      void change(task.id, fields).then((done) => { if (!done) setToast(null); }); // It isn't completed after all.
    },
    remove: removeTask,
  }), [change, removeTask]);

  const add: Adding = {
    task: async (title) => {
      const added = await tasks.add({ title, due_date: chosen });
      if (added) setToast({ text: `Added for ${dayInSentence(chosen)}` });
      return added;
    },
    expense: async (fields) => {
      const warning = book && budgetWarning(book, fields);
      const added = await expenses.add(fields);
      if (!added || !book) return false;
      const month = fields.day.slice(0, 7);
      setToast({
        text: warning ?? `Added ${money(fields.amount, book.currency)}${month === book.month ? "" : ` to ${monthName(month)}`}`,
        undo: () => void expenses.remove(added.result.id),
      });
      return true;
    },
    job: async (fields) => {
      const added = await applications.save(() => api.jobs.add(fields));
      if (added) setToast({ text: `Added ${added.result.company}`, undo: () => void applications.remove(added.result.id) });
      return !!added;
    },
  };

  // One line is enough, also when the server can't be reached and all of them say so.
  const parts = [tasks, expenses, applications, news, habits, fitness, review];
  const error = parts.find((part) => part.error)?.error;
  const missing = !list || !book || !jobs || !news.stories;
  const retry = () => parts.forEach((part) => part.load());
  const dismiss = () => parts.forEach((part) => part.error && part.setError(null));

  // In each column one card takes the room that is left, and fills it if it has enough to show.
  const unseen = news.stories?.filter((s) => !s.seen_at).length ?? 0;
  const newsGrows = roomy && unseen > (wide ? 0 : 4);
  const plannerGrows = roomy && (wide || !newsGrows) && !!list && tasksAfter(list.tasks.filter((t) => !t.completed_at), chosen).length >= PLENTY;
  const jobsGrow = roomy && !(wide && newsGrows);
  const wait = (name: string) => !error && <Waiting name={name} />;
  const planner = list ? <Planner key="planner" list={list} jobs={jobs ?? []} book={book} grows={plannerGrows} day={chosen} onDay={setDay} actions={actions} /> : wait("tasks");
  const moneyCard = book ? <MoneyCard key="money" book={book} grows={wide} /> : wait("expenses");
  const jobsCard = jobs ? <JobsCard key="jobs" jobs={jobs} grows={jobsGrow} /> : wait("applications");
  const newsCard = news.stories ? <NewsCard key="news" stories={news.stories} shown={roomy ? 4 : 3} grows={newsGrows} /> : wait("news");
  const habitsCard = !!habits.habits?.length && <HabitsCard key="habits" habits={habits.habits} onMark={(h, d, count) => habits.mark(h.id, { [d]: count })} />;
  const fitnessCard = fitness.fitness && isUsed(fitness.fitness) && <FitnessCard key="fitness" fitness={fitness.fitness} />;
  const reviewCard = <ReviewCard review={review.review} back={back} onBack={setBack} compact={!roomy || !isFresh()} />;
  const columns: ReactNode[][] = wide ? [[planner, habitsCard, fitnessCard], [moneyCard], [jobsCard, newsCard]]
    : roomy ? [[planner, habitsCard, fitnessCard, newsCard], [moneyCard, jobsCard]]
    : [[planner, habitsCard, fitnessCard, moneyCard, jobsCard, newsCard]];
  const growing: ReactNode[] = [plannerGrows && planner, jobsGrow && jobsCard];

  return (
    <main className="tasks dashboard">
      <div className="tasks-main">
        <header className="tasks-header">
          <div>
            <h1>{greeting()}, {user.name.split(" ")[0]}</h1>
            <p>{new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</p>
          </div>
          <a className="icon-button mobile-only" href="#settings" aria-label="Settings"><SettingsIcon /></a>
        </header>
        {error && (
          <Banner error action={missing
            ? { label: "Try again", icon: <RetryIcon />, run: retry }
            : { label: "Dismiss", icon: <CloseIcon />, run: dismiss }}>{error}</Banner>
        )}
        <div className="tasks-scroll" ref={scroll}>
          <div className="tasks-inner">
            {!phone && <QuickAdd day={chosen} book={book} adding={add} />}
            {connect && <a className="unread-line" href="#chat"><ChatIcon /><span>Connect your Telegram to chat with your bot here</span><ForwardIcon /></a>}
            {unread && <a className="unread-line" href="#chat"><ChatIcon /><span>{bot} has written to you</span><ForwardIcon /></a>}
            {reviewCard}
            <div className={`dash-grid of-${columns.length}`}>
              {columns.map((cards, i) => <div key={i}>{cards.map((card, j) => card && <div key={j} className={growing.includes(card) ? "dash-cell grows" : "dash-cell"}>{card}</div>)}</div>)}
            </div>
          </div>
        </div>
        {phone && <button className="add-button" onClick={() => setAdding(true)} aria-label="Add something"><PlusIcon /></button>}
        {toast && (
          <div className="toast" role="status">
            <DoneIcon /> {toast.text}
            {toast.undo && <button onClick={() => { toast.undo!(); setToast(null); }}><UndoIcon /> Undo</button>}
          </div>
        )}
      </div>
      {adding && (
        <Sheet label="Add something" onClose={() => setAdding(false)}>
          <QuickAdd day={chosen} book={book} adding={add} onSent={() => setAdding(false)} />
        </Sheet>
      )}
    </main>
  );
}

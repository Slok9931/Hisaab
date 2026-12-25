import { useEffect } from "react";
import { thisMonth } from "../expenses";
import { latestWeek } from "../review";
import { useAppStore } from "../store";
import { books, fitness, habits, jobs, notes, reviews, stories, tasks } from "../store/resources";

/** Loads the other pages while you look at the first one, so that they open at once. */
export function useLoadAhead() {
  const { dispatch, getState } = useAppStore();
  useEffect(() => {
    let left = false;
    const run = async () => {
      const [month, week] = [thisMonth(), latestWeek()];
      // One after another, so that they don't hold up what you are looking at.
      if (!getState().tasks.data) await dispatch(tasks.load(undefined, { quiet: true }));
      if (!left && !getState().habits.data) await dispatch(habits.load(undefined, { quiet: true }));
      if (!left && !getState().books.data?.[month]) await dispatch(books.load(month, { quiet: true }));
      if (!left && !getState().fitness.data) await dispatch(fitness.load(undefined, { quiet: true }));
      if (!left && !getState().jobs.data) await dispatch(jobs.load(undefined, { quiet: true }));
      if (!left && !getState().notes.data) await dispatch(notes.load(undefined, { quiet: true }));
      if (!left && !getState().reviews.data?.[week]) await dispatch(reviews.load(week, { quiet: true }));
      if (!left && !getState().stories.data) await dispatch(stories.load(undefined, { quiet: true }));
    };
    const timer = setTimeout(run, 0); // After the page you are on has asked for its own.
    return () => { left = true; clearTimeout(timer); };
  }, [dispatch, getState]);
}

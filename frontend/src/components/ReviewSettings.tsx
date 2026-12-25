import { useBot } from "../hooks/useBot";
import { useReview } from "../hooks/useReview";
import { latestWeek } from "../review";
import { CloseIcon, ForwardIcon, UpcomingIcon } from "./Icons";
import { Banner } from "./ui/Banner";

/** The switch for the bot's note about the week, which the dashboard shows. */
export function ReviewSettings({ connect }: { connect: boolean }) {
  const { name } = useBot();
  const { review, error, setAutomatic, setError } = useReview(latestWeek());
  if (connect) return <a href="#chat"><UpcomingIcon /> Connect Telegram for {name}’s note <ForwardIcon /></a>;
  return (
    <>
      {error && <Banner action={{ label: "Dismiss", icon: <CloseIcon />, run: () => setError(null) }}>{error}</Banner>}
      <button role="switch" aria-checked={!!review?.automatic} disabled={!review} onClick={() => setAutomatic(!review?.automatic)}>
        <UpcomingIcon />
        <span className="item-text">Every Sunday at 7 am<small>{name} writes a note for your dashboard</small></span>
        <i className="toggle" aria-hidden="true" />
      </button>
      <p className="item-hint">Sends {name} your figures in Telegram: spending by category, companies and portals, habits, and what is due.</p>
    </>
  );
}

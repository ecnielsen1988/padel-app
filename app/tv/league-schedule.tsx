import { leaguePoolLabel, type LeagueCalendarMatch } from "@/lib/partnerLeague";
import { matchCourtLabel } from "@/lib/playerMatches";
import styles from "./tv.module.css";

const dateFormat = new Intl.DateTimeFormat("da-DK", {
  weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
});

export function TvLeagueSchedule({ matches }: { matches: LeagueCalendarMatch[] }) {
  return <ol className={styles.schedule}>
    {matches.map((match, index) => (
      <li key={index} data-division={match.division}>
        <time dateTime={match.date + "T" + match.start_time}>
          {dateFormat.format(new Date(match.date))}
          <strong>{match.start_time.slice(0, 5)}</strong>
        </time>
        <div className={styles.pairs}>
          <div>{match.home_names.join(" & ")}</div>
          <div>{match.away_names.join(" & ")}</div>
        </div>
        <div className={styles.venue}>
          <strong>{match.location}</strong>
          {matchCourtLabel(match.court)}
        </div>
        <span>{leaguePoolLabel(match.division, match.pool)}</span>
      </li>
    ))}
  </ol>;
}

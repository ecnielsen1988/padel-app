import { leaguePoolLabel, type TvLeaguePool } from "@/lib/partnerLeague";
import styles from "./tv.module.css";

const setDifferenceFormat = new Intl.NumberFormat("da-DK", { signDisplay: "exceptZero" });

export function TvLeagueStandings({ pools }: { pools: TvLeaguePool[] }) {
  return <div className={styles.leagueGrid}>
    {pools.map((pool) => <section key={pool.id} className={styles.leaguePool} data-division={pool.division}>
      <h2 id={`tv-pool-${pool.id}`}>{leaguePoolLabel(pool.division, pool.number)}</h2>
      <table aria-labelledby={`tv-pool-${pool.id}`}>
        <colgroup>
          <col className={styles.leaguePosition} /><col /><col className={styles.leaguePointColumn} /><col className={styles.leagueSetColumn} />
        </colgroup>
        <thead>
          <tr><th scope="col">Nr.</th><th scope="col">Par</th><th scope="col">Point</th><th scope="col" aria-label="Sætforskel">Sæt ±</th></tr>
        </thead>
        <tbody>
          {pool.standings.map(({ place, names, points, setDifference }, index) => {
            const pair = names.join(" & ");
            return <tr key={index}>
              <td className={styles.leagueRank}>{place}</td>
              <th scope="row"><span className={styles.leagueNames} data-long={pair.length > 36 || undefined}>{pair}</span></th>
              <td className={styles.leaguePoints}>{points}</td>
              <td className={styles.leagueSetDifference}>{setDifferenceFormat.format(setDifference)}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </section>)}
  </div>;
}

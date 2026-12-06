import { leaguePoolLabel, type TvLeaguePool } from "@/lib/partnerLeague";
import styles from "./tv.module.css";

export function TvLeagueStandings({ pools }: { pools: TvLeaguePool[] }) {
  return <div className={styles.leagueGrid}>
    {pools.map((pool) => <section key={pool.id} className={styles.leaguePool} data-division={pool.division}>
      <h2 id={`tv-pool-${pool.id}`}>{leaguePoolLabel(pool.division, pool.number)}</h2>
      <table aria-labelledby={`tv-pool-${pool.id}`}>
        <colgroup><col className={styles.leaguePosition} /><col /><col className={styles.leagueMetric} /><col className={styles.leagueMetric} /></colgroup>
        <thead>
          <tr><th scope="col">Nr.</th><th scope="col">Par</th><th scope="col">Spil</th><th scope="col">Point</th></tr>
        </thead>
        <tbody>
          {pool.standings.map(({ place, names, played, points }, index) => <tr key={index}>
            <td>{place}</td>
            <th scope="row"><span className={styles.leagueNames}>{names.join(" & ")}</span></th>
            <td>{played}</td>
            <td className={styles.leaguePoints}>{points}</td>
          </tr>)}
        </tbody>
      </table>
    </section>)}
  </div>;
}

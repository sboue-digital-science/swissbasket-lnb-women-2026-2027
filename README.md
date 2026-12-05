# NLB Women 2026-27: standings and results

Interactive dashboard of the Swiss women's second league (NLB Women), season 2026-27:
https://sboue-digital-science.github.io/swissbasket-lnb-women-2026-2027/

- **Standings race**: the table after each game date, ranked by win percentage, then by the FIBA tie-breakers (head-to-head record, head-to-head points difference, head-to-head points scored, overall points difference, overall points scored). It is not the official table.
- **Results and calendar**: every game, home team down the side and away team across the top; played games show the score, the others their date. Video links when basketplan lists them.

## Data

`refresh-lnb.mjs` reads the [basketplan.ch schedule](https://basketplan.ch/showLeagueSchedule.do?federationId=12&seasonId=31&cateCode=L9&sex=F&leagueHoldingId=0&runde=&matchDays=) (every phase listed in its competition menu) and writes `dash.json` and `games.csv`. No box scores are published for this league yet, so there are no team or player statistics.

The GitHub Actions workflow `refresh-lnb.yml` runs every **Friday, Saturday and Sunday at 22:00 CET** (and on demand from the Actions tab → *Run workflow*).

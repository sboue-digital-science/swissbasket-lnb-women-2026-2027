# NLB Women 2026-27: standings and results

Interactive dashboard of the Swiss women's second league (NLB Women), season 2026-27:
https://sboue-digital-science.github.io/swissbasket-lnb-women-2026-2027/

- **Standings race**: the table after each game date, ranked by win percentage, then by the FIBA tie-breakers (head-to-head record, head-to-head points difference, head-to-head points scored, overall points difference, overall points scored). It is not the official table.
- **Player profile: age and height**: players by age and by height (league in grey, the selected team in its colour).
- **Age and height by team**: one row per team, a dot per player and the team's average.
- **Players**: the season's player list with age, height, positions, citizenships, NLB games and other competitions; names link to the swiss.basketball profiles.
- **Results and calendar**: every game, home team down the side and away team across the top; played games show the score, the others their date. Video links when basketplan lists them.

## Data

`refresh-lnb.mjs` reads the [basketplan.ch schedule](https://basketplan.ch/showLeagueSchedule.do?federationId=12&seasonId=31&cateCode=L9&sex=F&leagueHoldingId=0&runde=&matchDays=) (every phase listed in its competition menu) and writes `dash.json` and `games.csv`. `players-lnb.mjs` reads the [player list](https://swiss.basketball/national-competitions/nlb/women/players) and each player's profile from swiss.basketball (league 7) and writes `players.json` and `players.csv`. No box scores are published for this league yet, so there are no game statistics for teams or players.

The GitHub Actions workflow `refresh-lnb.yml` runs every **Friday, Saturday and Sunday at 22:00 CET** (and on demand from the Actions tab → *Run workflow*).

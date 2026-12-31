# NLB Women 2026-27: standings and results

Interactive dashboard of the Swiss women's second league (NLB Women), season 2026-27:
https://sboue-digital-science.github.io/swissbasket-lnb-women-2026-2027/

- **Standings race**: the table after each game date, ranked by win percentage, then by the FIBA tie-breakers (head-to-head record, head-to-head points difference, head-to-head points scored, overall points difference, overall points scored). It is not the official table.
- **Player profile: age and height**: players by age and by height (league in grey, the selected team in its colour).
- **Age and height by team**: one row per team, a dot per player and the team's average.
- **Players**: the season's player list with age, height, positions, citizenships, NLB games and other competitions; names link to the swiss.basketball profiles.
- **Team statistics**: teams ranked on points, points conceded, point difference, win %, 3-pointers, quarters won, 4th quarters, half-time leads and comebacks, close games, last 5 games, opponents' strength (played and to come), 3-point share and top scorer's share.
- **Scoring by quarter**, **Form, home and away, and game situations**, **Roster profile** (by position, trained in Switzerland, under 20, other competitions).
- **Results and calendar**: every game, home team down the side and away team across the top; played games show the score, the others their date. Video links when basketplan lists them.
- **Share of players and points**: as soon as a citizenship, position, trained-in-Switzerland or age filter is on, two donuts show the selection's share of the players and of the points (of the league, or of the selected team).
- **Comparison**: once a team is selected, *Compare with* picks a second team: a head-to-head record (scores, quarters, video) and both teams highlighted in the standings race, team statistics, tables, age and height charts and player table. The first team keeps its club colour; the second keeps its own unless the two are too close to tell apart.

## Data

`refresh-lnb.mjs` reads the [basketplan.ch schedule](https://basketplan.ch/showLeagueSchedule.do?federationId=12&seasonId=31&cateCode=L9&sex=F&leagueHoldingId=0&runde=&matchDays=) (every phase listed in its competition menu) and writes `dash.json` and `games.csv`. `players-lnb.mjs` reads the [player list](https://swiss.basketball/national-competitions/nlb/women/players) and each player's profile from swiss.basketball (league 7) and writes `players.json` and `players.csv`. No box scores are published for this league yet, so there are no game statistics for teams or players.

The GitHub Actions workflow `refresh-lnb.yml` runs every evening: **Friday, Saturday and Sunday at 22:00 CET, Monday to Thursday at 23:00 CET** (and on demand from the Actions tab → *Run workflow*).

## Copyright

© 2026 S Boue Digital Science. All rights reserved. This repository is published for viewing only: no licence is granted to copy, modify, reuse or republish its code, design or texts, in whole or in part, without written permission. The data shown come from the sources listed in the dashboard's footer and remain theirs.

## Past seasons

The Season menu shows 2025-26, 2024-25 and 2023-24 (`?season=2025-26`), from `seasons/<season>/` (`dash.json`, `players.json`). They are finished and not
part of the evening refresh. After a change to the scripts, rebuild one with the workflow "Build a past season" (run by hand); it also rewrites
`seasons/dash-players.json`, the averages and best games shown in the player popup.

## Competition format 2026-27

Preliminary phase (one round), then an intermediate phase in two groups of 8 (places 1 to 8 and 9 to 16, results kept), then play-offs for the top 12:
round of 16 (8–9, 5–12, 7–10, 6–11), quarter-finals (with the teams ranked 1, 4, 2 and 3), both over two games, then the final four in one game each.
`refresh-lnb.mjs` marks the intermediate games `im: 1` or `im: 2` and the play-off games `po: 1`, from the names of the phases on basketplan.

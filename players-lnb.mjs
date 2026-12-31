// NLB Women 2026-27 players: the season's player list and each player's profile from swiss.basketball
// (as shown on https://swiss.basketball/national-competitions/nlb/women/players), merged with each team's roster
// (https://swiss.basketball/national-competitions/nlb/women/teams?tid=…): shirt number, positions, trained in Switzerland,
// previous team, and players listed by their team who have not played yet. Node 18+, no dependencies.
// Only the players' sporting details are read from the team pages (no contact details).
// Writes players.json (for the dashboard) and players.csv.
// lp: the last season she played in the NLB Women before this one (for the player popup).
// Env: LNB_LEAGUE (default 7 = NLB Women), LNB_SEASON (default 31 = 2026/2027; 28 = 2023/2024, run inside seasons/2023-24/).
import { writeFileSync, readFileSync } from 'node:fs';

const BASE = 'https://swiss.basketball/basketplan/';
const LEAGUE = process.env.LNB_LEAGUE || '7', SEASON = process.env.LNB_SEASON || '31', SEASON_NAME = `${1995 + +SEASON}/${1996 + +SEASON}`;
const LEAGUE_NAME = 'NLB Women';
const UA = { 'user-agent': 'Mozilla/5.0 (player list refresh; sboue-digital-science)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); }
    catch (e) { if (i === 2) throw e; await sleep(2000 * (i + 1)); }
  }
}
const ent = s => (s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const attrs = tag => Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], ent(m[2])]));
const POS = { 1: 'PG', 2: 'SG', 3: 'SF', 4: 'PF', 5: 'C' };
const CODE_FIX = { MOT: 'MNE', ROM: 'ROU' }, fixc = c => CODE_FIX[c] || c || '';
const CN = { SUI: 'Switzerland', USA: 'United States', FRA: 'France', CAN: 'Canada', ESP: 'Spain', POL: 'Poland', CRO: 'Croatia', GER: 'Germany', IRL: 'Ireland',
  GRE: 'Greece', ITA: 'Italy', SWE: 'Sweden', SLO: 'Slovenia', CUB: 'Cuba', HUN: 'Hungary', RUS: 'Russia', POR: 'Portugal', GBR: 'Great Britain', NED: 'Netherlands',
  ANG: 'Angola', UKR: 'Ukraine', BEL: 'Belgium', TAN: 'Tanzania', SRB: 'Serbia', MNE: 'Montenegro', BIH: 'Bosnia and Herzegovina', AUT: 'Austria', CZE: 'Czechia',
  ENG: 'England', ISR: 'Israel', LAT: 'Latvia', LTU: 'Lithuania', NGR: 'Nigeria', SEN: 'Senegal', MLI: 'Mali', CMR: 'Cameroon', BRA: 'Brazil', ARG: 'Argentina',
  AUS: 'Australia', NZL: 'New Zealand', DEN: 'Denmark', FIN: 'Finland', NOR: 'Norway', LUX: 'Luxembourg', TUR: 'Türkiye', ROU: 'Romania', BUL: 'Bulgaria',
  SVK: 'Slovakia', MKD: 'North Macedonia', ALB: 'Albania', KOS: 'Kosovo', MAR: 'Morocco', COD: 'DR Congo', CGO: 'Congo', CIV: "Côte d'Ivoire", JPN: 'Japan', MEX: 'Mexico', DOM: 'Dominican Republic',
  GHA: 'Ghana', MRI: 'Mauritius', PHI: 'Philippines', ETH: 'Ethiopia', CHN: 'China', BOL: 'Bolivia' };

const list = await get(`${BASE}showPersonsPlayingInLeagueXML.do?lang=fr&xmlView=rss&leagueId=${LEAGUE}&seasonId=${SEASON}`);
const roster = [...list.matchAll(/<PlayerTeam ([^>]*)>([\s\S]*?)<\/PlayerTeam>/g)].map(m => {
  const a = attrs(m[1]), id = (m[2].match(/<playerId id="(\d+)"/) || [])[1];
  const teams = [...m[2].matchAll(/<TeamAndClub ([^>]*)>[\s\S]*?<teamId id="(\d+)"/g)].map(t => ({ ...attrs(t[1]), teamId: +t[2] }));
  return { id, ...a, teams };
}).filter(p => p.id);
if (!roster.length) throw new Error('Player list is empty — the feed may have changed.');
console.log(`Player list: ${roster.length} players`);

// team rosters: teams from dash.json (refresh-lnb.mjs runs first)
const DASH = JSON.parse(readFileSync('dash.json', 'utf8')), TIDS = DASH.tid || [], TNAME = new Map(TIDS.map((id, i) => [id, DASH.teams[i]]));
const ROSTER = new Map();   // "personId|teamId" -> roster entry
for (const tid of TIDS) {
  const x = await get(`${BASE}findTeamById.do?lang=fr&xmlView=rss&teamId=${tid}&resultType=big&seasonId=${SEASON}`);
  const members = (x.match(/<teamMembers>([\s\S]*?)<\/teamMembers>/) || ['', ''])[1];
  for (const m of members.matchAll(/<TeamPersonRSS ([^>]*)>/g)) {
    const a = attrs(m[1]);
    if (!a.personId) continue;
    ROSTER.set(`${a.personId}|${tid}`, { id: a.personId, tid, name: a.name, nr: a.playerNr || '', by: +a.birthYear || null, h: +a.size || null,
      pos: (a.positions || '').split(',').map(s => s.trim()).filter(Boolean), c: [fixc(a.nationality1), fixc(a.nationality2)].filter(Boolean),
      ch: a.trainedInSwiss === 'true', orig: a.originTeam || '' });
  }
  await sleep(200);
}
console.log(`Team rosters: ${ROSTER.size} players in ${TIDS.length} teams`);

// player statistics: the "Statistiques" tab of each team page (games, points, 3-pointers made), summed over the season's phases
const HOLD = (DASH.holdings || []).map(h => h.id), STAT = new Map();   // "personId|teamId" -> { g, pts, p3 }
for (const tid of TIDS) for (const hid of HOLD) {
  const x = await get(`${BASE}showTeamOverview.do?lang=fr&xmlView=rss&seasonId=${SEASON}&teamId=${tid}&leagueHoldingId=${hid}`);
  for (const m of x.matchAll(/<PersonAverages ([^>]*)>([\s\S]*?)<\/PersonAverages>/g)) {
    const pid = (m[2].match(/<playerId id="(\d+)"/) || [])[1];
    if (!pid) continue;
    const sum = f => +((m[2].match(new RegExp(`<${f} [^>]*sum="([\\d.]+)"`)) || [])[1] || 0);
    const k = `${pid}|${tid}`, o = STAT.get(k) || { g: 0, pts: 0, p3: 0 };
    o.g += +attrs(m[1]).gameCount || 0; o.pts += sum('pointsAv'); o.p3 += sum('threePointsSuccessAv');
    STAT.set(k, o);
  }
  await sleep(200);
}
console.log(`Team statistics: ${STAT.size} player rows`);
// players on a roster but not (yet) on the league's player list
for (const r of ROSTER.values()) {
  const p = roster.find(q => q.id === r.id);
  if (!p) roster.push({ id: r.id, name: r.name, pseudonym: r.name, teams: [{ teamId: r.tid }] });
  else if (!p.teams.some(t => t.teamId === r.tid)) p.teams.push({ teamId: r.tid });
}

const out = [], failed = [];
for (const p of roster) {
  try {
    const x = await get(`${BASE}showPersonStatisticOverView.do?lang=fr&xmlView=rss&personId=${p.id}&personStatisticOverViewMode=seasonLeagueLeagueHolding`);
    const o = attrs((x.match(/<PersonOverView ([^>]*)>/) || ['', ''])[1]);
    // games this season, by competition and team
    let nlb = 0; const other = new Map(); let seasons = new Set(), before = new Set();   // before: seasons with a game played here before this one
    for (const s of x.matchAll(/<PersonOverViewSeason ([^>]*)>([\s\S]*?)<\/PersonOverViewSeason>/g)) {
      const season = attrs(s[1]).seasonName;
      for (const h of s[2].matchAll(/<PersonOverViewLeagueHolding ([^>]*)>/g)) {
        const a = attrs(h[1]);
        if (a.leagueName === LEAGUE_NAME && season <= SEASON_NAME) seasons.add(season);
        if (a.leagueName === LEAGUE_NAME && season < SEASON_NAME && +a.gameCount) before.add(season);
        if (season !== SEASON_NAME) continue;
        if (a.leagueName === LEAGUE_NAME) nlb += +a.gameCount || 0;
        else if (!/friendly/i.test(a.leagueName)) { const k = `${a.leagueName} – ${a.teamName}`; other.set(k, (other.get(k) || 0) + (+a.gameCount || 0)); }
      }
    }
    const pos = (o.positionsStr || '').split(',').map(s => s.trim()).filter(Boolean);
    for (const t of p.teams.length ? p.teams : [{}]) {
      // the team's roster wins for number, positions, height, year of birth and citizenships
      const r = ROSTER.get(`${p.id}|${t.teamId}`);
      out.push({
      id: +p.id, n: p.pseudonym || p.name, fam: o.playerFamilyName || p.familyName || '', first: o.playerFirstName || p.firstName || '',
      tid: t.teamId || null, team: t.teamName || TNAME.get(t.teamId) || '', by: r?.by || +o.birthYear || null, h: r?.h || +o.size || null,
      pos: (r && r.pos.length ? r.pos : pos).map(n => POS[n] || n), c: r && r.c.length ? r.c : [fixc(o.nationality_1), fixc(o.nationality_2)].filter(Boolean),
      nr: r ? r.nr : '', ch: r ? r.ch : null, orig: r ? r.orig : '', roster: !!r,
      sg: STAT.get(`${p.id}|${t.teamId}`)?.g || 0, pts: STAT.get(`${p.id}|${t.teamId}`)?.pts || 0, p3: STAT.get(`${p.id}|${t.teamId}`)?.p3 || 0,
      gp: nlb, seasons: seasons.size, lp: [...before].sort().pop()?.replace(/\/\d\d/, '-') || undefined, other: [...other].map(([k, g]) => `${k} (${g})`),
      url: `https://swiss.basketball/national-competitions/nlb/women/players?pid=${p.id}`,
    }); }
    await sleep(250);
  } catch (e) { failed.push(p.id); console.log(`  ! ${p.id} ${p.name}: ${e.message}`); }
}
out.sort((a, b) => a.team.localeCompare(b.team) || a.n.localeCompare(b.n));
const cn = {}; for (const p of out) for (const c of p.c) cn[c] = CN[c] || c;
writeFileSync('players.json', JSON.stringify({ asof: new Date().toISOString().slice(0, 10), season: SEASON_NAME, players: out, cn }));
const q = v => v == null ? '' : /[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
const rows = out.map(p => ({ player_id: p.id, name: p.n, team: p.team, shirt_number: p.nr, on_team_roster: p.roster, trained_in_switzerland: p.ch, previous_team: p.orig, birth_year: p.by, height_cm: p.h, positions: p.pos.join('/'),
  nationality_1: p.c[0] || '', nationality_2: p.c[1] || '', nlb_games_season: p.gp, stat_games: p.sg, points: p.pts, three_pointers_made: p.p3, nlb_seasons: p.seasons, other_competitions_season: p.other.join('; '), profile_url: p.url }));
writeFileSync('players.csv', '﻿' + [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(q).join(','))].join('\n') + '\n');
console.log(`players.json: ${out.length} player-team rows (${roster.length} players)${failed.length ? `, ${failed.length} failed: ${failed.join(', ')}` : ''}.`);
if (failed.length > roster.length / 10) process.exitCode = 1;

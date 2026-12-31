// NLB Women 2026-27: schedule and results from basketplan.ch (Node 18+, no dependencies).
// basketplan has no FIBA LiveStats box scores for this league; each game's page gives the players' points and 3-pointers made
// (from the score sheet), used for the season highs.
//
// 1. Reads the season schedule: the default page shows the first phase; every other phase listed in its
//    competition menu (e.g. play-offs, once basketplan adds them) is fetched too.
// 2. Writes dash.json (teams, every fixture with date, score and video link, the played games) and games.csv.
//
// Env: LNB_SCHEDULE=url1,url2 to read given schedule pages instead.
//      LNB_SEASON=28|29|30 (2023/2024 … 2025/2026): a finished season, run inside seasons/<season>/ (see build-season.yml);
//      no club videos are searched then, and the data's date is the last game's.
import { writeFileSync, readFileSync } from 'node:fs';

const SEASON = process.env.LNB_SEASON || '31', PAST = SEASON !== '31';
const SCHED_URL = h => `https://basketplan.ch/showLeagueSchedule.do?federationId=12&seasonId=${SEASON}&cateCode=L9&sex=F&leagueHoldingId=${h}&runde=&matchDays=`;
const UA = { 'User-Agent': 'Mozilla/5.0 (sboue-digital-science NLB Women stats)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const txt = s => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

async function get(url, headers = UA) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers, cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) { if (i === 2) throw e; await sleep(2000 * (i + 1)); }
  }
}

// one row per game: number, date, round ("Day 1"), phase, home and away team (basketplan team id and name), score, links
function parseSchedule(html) {
  const phases = {};
  for (const m of html.matchAll(/class="titleBar"[\s\S]*?<td[^>]*>([\s\S]*?)<\/td>[\s\S]*?leagueHoldingId=(\d+)/g))
    phases[m[2]] = txt(m[1]).replace(/^Aper\S* du match\s*/i, '').replace(/^Spiel\S*bersicht\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '');
  const rows = html.split(/<tr onmouseover="highlightThisRowColor/).slice(1).map(r => r.slice(0, r.indexOf('</tr>')));
  const games = [];
  for (const r of rows) {
    const no = r.match(/showGameOverview\.do\?gameId=(\d+)"[^>]*>\s*([\w-]+)\s*</) || [];
    if (!no[2]) continue;
    const day = r.match(/findMatchdaysById\.do\?leagueHoldingId=(\d+)[^>]*>([\s\S]*?)<\/a>/);
    const teams = [...r.matchAll(/findTeamById\.do\?teamId=(\d+)"[^>]*>([\s\S]*?)<\/a>/g)].map(m => ({ id: +m[1], name: txt(m[2]) }));
    if (teams.length < 2) continue;
    const sc = r.match(/>\s*(\d+)\s*<\/td>\s*<td[^>]*>\s*:\s*<\/td>\s*<td[^>]*>\s*(\d+)\s*</);
    const dt = txt(r).match(/(\d\d)\.(\d\d)\.(\d\d)(?:\s+(\d\d:\d\d))?/);
    const ls = r.match(/geniussports\.com\/u\/[A-Z]+\/(\d+)/);
    const yt = r.match(/youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})/);
    games.push({
      no: no[2], bp: +no[1], date: dt ? `20${dt[3]}-${dt[2]}-${dt[1]}` : '', time: dt && dt[4] ? dt[4] : '',
      day: day ? txt(day[2]) : '', phase: day ? (phases[day[1]] || '') : '',
      home: teams[0], away: teams[1], hs: sc ? +sc[1] : null, as: sc ? +sc[2] : null,
      ls: ls ? +ls[1] : null, yt: yt ? yt[1] : null,
    });
  }
  return games;
}

// ---- schedule: every phase of the season ----
const sched = [], used = [], holdings = [];
if (process.env.LNB_SCHEDULE) for (const u of process.env.LNB_SCHEDULE.split(',')) { sched.push(...parseSchedule(await get(u))); used.push(u); }
else {
  const first = await get(SCHED_URL(0)); used.push(SCHED_URL(0));
  sched.push(...parseSchedule(first));
  const menu = ((first.match(/<select[^>]*name="leagueHoldingId"[\s\S]*?<\/select>/) || [''])[0]).matchAll(/<option value="(\d+)"(\s+selected)?[^>]*>([^<]*)</g);
  for (const [, id, sel, name] of menu) {
    holdings.push({ id: +id, phase: txt(name) });
    if (!sel) { console.log(`Phase: ${txt(name)} (${id})`); sched.push(...parseSchedule(await get(SCHED_URL(id)))); used.push(SCHED_URL(id)); }
  }
}
if (!sched.length) throw new Error('No games found on the schedule page(s).');

// quarter scores: the swiss.basketball feed of each phase (basketplan game id -> [home Q1–Q4], [away Q1–Q4])
const QS = new Map();
for (const h of holdings) {
  try {
    const x = await get(`https://swiss.basketball/basketplan/showLeagueSchedule.do?lang=fr&xmlView=rss&leagueId=7&seasonId=${SEASON}&daysBack=2000&daysFuture=500&totalGames=2000&resultType=big&leagueHoldingId=${h.id}`);
    for (const m of x.matchAll(/<GameRSS [^>]*\bid="(\d+)"[^>]*>([\s\S]*?)<\/GameRSS>/g)) {
      const q = side => { const t = (m[2].match(new RegExp(`<${side}Team [^>]*>`)) || [''])[0]; return [1, 2, 3, 4].map(i => +((t.match(new RegExp(`resultQ${i}="(\\d+)"`)) || [])[1] ?? NaN)); };
      const hq = q('home'), aq = q('guest');
      if (hq.every(Number.isFinite) && aq.every(Number.isFinite)) QS.set(+m[1], [hq, aq]);
    }
  } catch (e) { console.log(`  ! quarter scores for phase ${h.id}: ${e.message}`); }
}
console.log(`Quarter scores: ${QS.size} games`);

// ---- teams: by basketplan team id (a club can appear under two names, e.g. "Lausanne Prilly Basket" and
// "Lausanne-Ville/Prilly Basket"); the name used most often wins ----
const names = new Map();
for (const g of sched) for (const t of [g.home, g.away]) {
  const m = names.get(t.id) || new Map(); m.set(t.name, (m.get(t.name) || 0) + 1); names.set(t.id, m);
}
const ids = [...names.keys()].map(id => ({ id, name: [...names.get(id)].sort((a, b) => b[1] - a[1])[0][0] })).sort((a, b) => a.name.localeCompare(b.name));
// 3-letter codes for the results grid (no FIBA codes for this league); unknown teams: first three letters
const CODE = { 1269: 'ELF', 398: 'RIV', 406: 'MUR', 407: 'LPB', 4110: 'MAR', 4112: 'BCW', 4658: 'BCF', 515: 'BCA', 5527: 'VIL',
  5645: 'LDG', 5646: 'NBF', 6524: 'USY', 681: 'SIO', 692: 'BLO', 7485: 'BCZ', 787: 'BEL',
  445: 'LAN', 6847: 'GCW', 7462: 'GCZ' };   // former teams: Lancy PLO and Goldcoast Wallabies (2023-24), GC Zürich (2025-26)
const used3 = new Set(Object.values(CODE));
const code = t => CODE[t.id] || (() => { let c = t.name.replace(/^(BC|BBC|USY)\s+/i, '').normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(); while (used3.has(c)) c = c.slice(0, 2) + String.fromCharCode(c.charCodeAt(2) + 1); used3.add(c); return c; })();
// Game videos that basketplan does not link, found by hand on the clubs' own YouTube channels (live streams of their home games):
// Pallacanestro Bellinzona (youtube.com/@pallacanestrobellinzona) and SP Muraltese (youtube.com/@SPMuraltese).
// Keyed by 'date HOME-AWAY' (3-letter codes); a link on basketplan wins. Where a club split a stream into parts, the first part is linked.
const CLUB_VIDEOS = {
  '2026-09-26 BEL-ELF': 'QacBMcAXNNc',
  '2026-10-10 BEL-BCA': 'Pn33N1YtagA',
  '2026-10-25 BEL-LPB': 'u9A0lMjtT5Y',
  '2026-11-14 BEL-NBF': '1beflZ_ylyA',
  '2026-11-29 BEL-BCW': 'EKIDgAC2JrI',
  '2026-12-12 BEL-SIO': 'Em3oifP5nLk',
  '2027-01-09 BEL-MUR': 'Gp61VbCED6Y',
  '2027-01-30 BEL-VIL': 'ZAMYInvBtXU',
  '2026-10-03 MUR-RIV': 'ESW46aWzetw',
  '2026-10-17 MUR-ELF': 'cWMaI2h5rdM',
  '2026-10-24 MUR-NBF': '66Z7IOefons',
  '2026-11-07 MUR-MAR': '-Hq0oznjx14',
  '2026-11-28 MUR-VIL': '0wwbQZLaoG0',
};
if (!PAST) for (const g of sched) if (!g.yt) { const k = `${g.date} ${CODE[g.home.id]}-${CODE[g.away.id]}`; if (CLUB_VIDEOS[k]) g.yt = CLUB_VIDEOS[k]; }
// Game videos the clubs stream on their own YouTube channels, found automatically from the channel's Live tab (stream ids, titles,
// how long ago each was streamed and its length; the streams' own pages show GitHub's servers a bot check, so they are not opened).
// - Bellinzona writes the date in each title ("LNBF Bellinzona vs. Sion (12.12.2026)"): a league stream with a home game's date is that game's.
// - Muraltese's titles have no date ("MURALTESE VS NYON BASKET"): for a home game played in the last 8 days, the stream from the last
//   8 days whose title names that opponent is taken; where the game was split into parts, the oldest part (the start of the game).
// Streams under 2 minutes, cup and youth games are skipped. A link on basketplan or in CLUB_VIDEOS wins. Any failure here only
// means no new videos: the rest of the refresh goes on.
const YT_CHANNELS = [
  { team: 'BEL', url: 'https://www.youtube.com/@pallacanestrobellinzona/streams', keep: /LNBF|NLB/i, by: 'date' },
  { team: 'MUR', url: 'https://www.youtube.com/@SPMuraltese/streams', keep: /muraltese/i, by: 'opponent' },
];
// how each opponent may be written in a title (lower case, no accents; the clubs' own spellings and typos included)
const YT_OPP = { BCA: /arlesheim/, BCF: /femina|bern/, BCW: /wi?n?terth?ur/, BCZ: /zu?e?rich|zurigo|lions/, BEL: /bell?inzona/, BLO: /blonay/,
  MUR: /muraltese/, ELF: /elfic|fribourg|friborgo/, LPB: /lausanne|losanna|prilly/, LDG: /lionnes|geneve|ginevra|saconnex/, MAR: /martigny/,
  NBF: /nyon/, RIV: /riva/, SIO: /sion/, USY: /usy|yverdon|bison/, VIL: /vill+ars/ };
const YT_HDR = { ...UA, 'Accept-Language': 'en-GB,en;q=0.8', Cookie: 'SOCS=CAI; CONSENT=YES+' };   // past YouTube's cookie page
const ytDec = s => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const ytNorm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// "Streamed 3d ago", "Streamed 2 weeks ago" → days (approximate; null if not written)
const ytAge = s => { const m = (s || '').match(/(\d+)\s*(h|hours?|d|days?|w|weeks?|mo|months?|y|years?)\b/i); if (!m) return null;
  const u = m[2][0].toLowerCase(), k = m[2].toLowerCase().startsWith('mo') ? 30 : { h: 1 / 24, d: 1, w: 7, y: 365 }[u]; return +m[1] * k; };
const ytSecs = s => s ? s.split(':').reduce((t, x) => t * 60 + +x, 0) : null;
function ytList(page) {   // one entry per stream on the Live tab, newest first: id, title, age in days, length in seconds
  return page.split('"lockupViewModel":{').slice(1).map(seg => {
    const id = (seg.match(/"contentId":"([A-Za-z0-9_-]{11})"/) || [])[1], t = (seg.match(/"lockupMetadataViewModel":\{"title":\{"content":"((?:[^"\\]|\\.)*)"/) || [])[1];
    let title = ''; try { title = t ? ytDec(JSON.parse(`"${t}"`)) : ''; } catch (e) { }
    return { id, title, age: ytAge((seg.match(/"content":"([^"]*\bago)"/) || [])[1]), len: ytSecs((seg.match(/"text":"(\d+:\d\d(?::\d\d)?)"/) || [])[1]) };
  }).filter(v => v.id && v.title);
}
const zurichDay = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(d);
async function clubVideos() {
  const known = new Set([...sched.map(g => g.yt), ...Object.values(CLUB_VIDEOS)].filter(Boolean)), today = zurichDay(new Date());
  const daysAgo = date => (Date.parse(today) - Date.parse(date)) / 864e5;
  for (const ch of YT_CHANNELS) {
    try {
      const need = sched.filter(g => !g.yt && g.date && CODE[g.home.id] === ch.team && (ch.by === 'date' || (g.hs != null && daysAgo(g.date) >= 0 && daysAgo(g.date) <= 8)));
      if (!need.length) continue;
      const vids = ytList(await get(ch.url, YT_HDR)).filter(v => !known.has(v.id) && ch.keep.test(v.title) && !/cup|coppa|\bU\d\d/i.test(v.title) && (v.len == null || v.len >= 120));
      let n = 0;
      for (const g of need) {
        let hit = null;
        if (ch.by === 'date') hit = vids.find(v => { const d = v.title.match(/(\d\d)\.(\d\d)\.(\d{4})/); return d && `${d[3]}-${d[2]}-${d[1]}` === g.date; });
        else { const re = YT_OPP[CODE[g.away.id]];   // the opponent: the part of the title after the last "vs" (or " - ")
          hit = re && vids.filter(v => v.age != null && v.age <= 8 && re.test(ytNorm(v.title.split(/\bvs\.?(?=\s)|\s-\s/i).pop()))).pop(); }
        if (hit) { g.yt = hit.id; known.add(hit.id); n++; console.log(`Video from the ${ch.team} channel: ${g.date} ${ch.team}-${CODE[g.away.id]} → ${hit.id} (${hit.title.replace(/\s+/g, ' ')})`); }
      }
      console.log(`${ch.team} channel: ${vids.length} league streams listed, ${n} new video${n === 1 ? '' : 's'} for ${need.length} game${need.length === 1 ? '' : 's'} without one.`);
    } catch (e) { console.log(`${ch.team} channel not read (${e.message}); no new videos from it.`); }
  }
}
if (!PAST) await clubVideos();
// Home towns (name, latitude, longitude, population in thousands: only used to name a dot that groups several nearby towns on the map),
// from each team's home hall; keyed by basketplan team id. A new team gets no dot until it is added here.
const CITY = {
  1269: ['Fribourg', 46.806, 7.162, 38],
  398: ['Riva San Vitale', 45.906, 8.971, 3],
  406: ['Muralto', 46.173, 8.802, 3],
  407: ['Prilly', 46.536, 6.604, 12],
  4110: ['Martigny', 46.102, 7.072, 21],
  4112: ['Winterthur', 47.500, 8.724, 120],
  4658: ['Bern', 46.948, 7.447, 134],
  515: ['Arlesheim', 47.494, 7.620, 9],
  5527: ['Villars-sur-Glâne', 46.790, 7.117, 12],
  5645: ['Grand-Saconnex', 46.232, 6.121, 12],
  5646: ['Nyon', 46.383, 6.239, 23],
  6524: ['Yverdon-les-Bains', 46.778, 6.641, 30],
  681: ['Sion', 46.233, 7.360, 35],
  692: ['Blonay', 46.466, 6.896, 13],
  7485: ['Zürich', 47.377, 8.540, 427],
  7462: ['Zürich', 47.377, 8.540, 427],
  445: ['Lancy', 46.190, 6.115, 34],
  6847: ['Küsnacht', 47.318, 8.583, 15],
  787: ['Bellinzona', 46.192, 9.017, 44],
};
const ti = new Map(ids.map((t, i) => [t.id, i]));

// ---- player points and 3-pointers of each played game (for the season highs) ----
// basketplan's game page lists each team's players with the figures of the score sheet: points and 3-pointers made are
// filled in; the other columns (2-pointers, free throws, rebounds…) stay empty for this league. One table per team, home first.
// A game is kept only if each team's points add up to its score. Games already read are taken from the last dash.json.
function parseBox(html) {
  const G = new Map();
  for (const m of html.matchAll(/showPersonStatisticOverView\.do\?personId=(\d+)/g)) {
    const p = m.index, rs = html.lastIndexOf('<tr', p), re = html.indexOf('</tr>', p), ts = html.lastIndexOf('<table', p);
    if (rs < 0 || re < 0) continue;
    const c = [...html.slice(rs, re).matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => txt(x[1]));
    if (c.length < 26) continue;   // columns: … 8 = 3-pointers made … 25 = points
    if (!G.has(ts)) G.set(ts, []);
    G.get(ts).push([+m[1], +c[25] || 0, +c[8] || 0]);
  }
  return [...G.values()].map(side => side.filter(r => r[1] || r[2]));   // [personId, points, 3-pointers made], players who scored
}
const OLD = new Map();
try { const o = JSON.parse(readFileSync('dash.json', 'utf8')); for (const f of o.fixtures || []) if (f.pb) OLD.set(`${f.date} ${o.tid[f.h]} ${o.tid[f.a]} ${f.hs}-${f.as}`, f.pb); } catch (e) { }
const BOX = new Map();
let boxNew = 0, boxBad = 0;
for (const g of sched.filter(g => g.hs != null)) {
  const k = `${g.date} ${g.home.id} ${g.away.id} ${g.hs}-${g.as}`;
  if (OLD.has(k)) { BOX.set(g.bp, OLD.get(k)); continue; }
  try {
    const b = parseBox(await get(`https://basketplan.ch/showGameOverview.do?gameId=${g.bp}`));
    const sum = side => side.reduce((t, r) => t + r[1], 0);
    if (b.length === 2 && sum(b[0]) === g.hs && sum(b[1]) === g.as) { BOX.set(g.bp, b); boxNew++; }
    else { boxBad++; console.log(`  ! game ${g.no} (${g.date}): player points do not add up to the score yet; skipped`); }
    await sleep(300);
  } catch (e) { boxBad++; console.log(`  ! game ${g.no}: ${e.message}`); }
}
console.log(`Player points: ${BOX.size} games (${boxNew} read now${boxBad ? `, ${boxBad} skipped` : ''}).`);
const isPO = g => /play-?off|final/i.test(g.phase);
// 2026-27: after the preliminary phase, an intermediate phase in two groups of 8 (places 1 to 8, and 9 to 16), results kept.
// Its games are marked im: 1 or 2 (from the places in the phase's name), and their game days, which start again at 1, "Int. day 1".
const imGroup = g => !g.phase || isPO(g) || /pr[ée]lim|vorrunde|first phase/i.test(g.phase) ? 0 : /\b(9|10|16)\b/.test(g.phase) ? 2 : 1;
for (const g of sched) if (imGroup(g) && /^day/i.test(g.day)) g.day = 'Int. ' + g.day.toLowerCase();

const fixtures = sched.map(g => ({ date: g.date, time: g.time, day: g.day, h: ti.get(g.home.id), a: ti.get(g.away.id), hs: g.hs, as: g.as,
  ls: g.ls, yt: g.yt, ...(QS.has(g.bp) && g.hs != null ? { q: QS.get(g.bp) } : {}), ...(BOX.has(g.bp) ? { pb: BOX.get(g.bp) } : {}), ...(isPO(g) ? { po: 1 } : {}), ...(imGroup(g) ? { im: imGroup(g) } : {}) }));
const games = sched.filter(g => g.hs != null).map(g => ({ date: g.date, day: g.day, phase: g.phase, h: ti.get(g.home.id), a: ti.get(g.away.id), hs: g.hs, as: g.as }))
  .sort((a, b) => a.date.localeCompare(b.date));

writeFileSync('dash.json', JSON.stringify({
  asof: PAST ? games.at(-1).date : new Date().toISOString().slice(0, 10), schedule: used, holdings,
  teams: ids.map(t => t.name), tcode: ids.map(code), tid: ids.map(t => t.id), city: ids.map(t => CITY[t.id] || null),
  total: fixtures.filter(f => !f.po).length, games, fixtures,
}));
const csv = rows => [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(v => v == null ? '' : /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v).join(','))].join('\n') + '\n';
writeFileSync('games.csv', csv(sched.map(g => ({ game: g.no, date: g.date, time: g.time, phase: g.phase, round: g.day,
  home: ids[ti.get(g.home.id)].name, away: ids[ti.get(g.away.id)].name, home_score: g.hs, away_score: g.as, video: g.yt ? `https://www.youtube.com/watch?v=${g.yt}` : '' }))));
console.log(`Schedule: ${sched.length} games, ${games.length} played, ${ids.length} teams, ${sched.filter(g => g.yt).length} with a video link.`);

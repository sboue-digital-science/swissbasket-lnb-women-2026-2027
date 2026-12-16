// NLB Women 2026-27: schedule and results from basketplan.ch (Node 18+, no dependencies).
// basketplan has no box scores for this league (no FIBA LiveStats links yet), so the dashboard shows
// the standings race and the results grid only.
//
// 1. Reads the season schedule: the default page shows the first phase; every other phase listed in its
//    competition menu (e.g. play-offs, once basketplan adds them) is fetched too.
// 2. Writes dash.json (teams, every fixture with date, score and video link, the played games) and games.csv.
//
// Env: LNB_SCHEDULE=url1,url2 to read given schedule pages instead.
import { writeFileSync } from 'node:fs';

const SCHED_URL = h => `https://basketplan.ch/showLeagueSchedule.do?federationId=12&seasonId=31&cateCode=L9&sex=F&leagueHoldingId=${h}&runde=&matchDays=`;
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
    const x = await get(`https://swiss.basketball/basketplan/showLeagueSchedule.do?lang=fr&xmlView=rss&leagueId=7&seasonId=31&daysBack=500&daysFuture=500&totalGames=2000&resultType=big&leagueHoldingId=${h.id}`);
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
  5645: 'LDG', 5646: 'NBF', 6524: 'USY', 681: 'SIO', 692: 'BLO', 7485: 'BCZ', 787: 'BEL' };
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
for (const g of sched) if (!g.yt) { const k = `${g.date} ${CODE[g.home.id]}-${CODE[g.away.id]}`; if (CLUB_VIDEOS[k]) g.yt = CLUB_VIDEOS[k]; }
// Game videos the clubs stream on their own YouTube channels (Live tab), found automatically: for each channel, the recent
// streams are read one by one (title, start time, length) and a stream is taken for one of the club's home games without a video
// when it starts on the game's day between 45 minutes before and 2 hours after tip-off (or, for an upcoming stream, when it is
// scheduled then); a date written in the title must be the game's. Where a club split a game into parts, the earliest part wins.
// Videos under 2 minutes are skipped. Any failure here only means no new videos: the rest of the refresh goes on.
const YT_CHANNELS = [
  { team: 'BEL', url: 'https://www.youtube.com/@pallacanestrobellinzona/streams', keep: /LNBF|NLB/i },
  { team: 'MUR', url: 'https://www.youtube.com/@SPMuraltese/streams', keep: /muraltese/i },
];
const YT_HDR = { ...UA, 'Accept-Language': 'en-GB,en;q=0.8', Cookie: 'SOCS=CAI; CONSENT=YES+' };   // past YouTube's cookie page
const ytIds = html => [...new Set([...html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)].map(m => m[1]))];
const ytDec = s => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\\u0026/g, '&');
function ytInfo(html) {
  const s = k => (html.match(new RegExp(`"${k}":"([^"]*)"`)) || [])[1];
  const title = ytDec((html.match(/<meta name="title" content="([^"]*)"/) || [])[1] || s('title') || '');
  const sched = s('scheduledStartTime'), start = s('startTimestamp') || (sched ? new Date(+sched * 1000).toISOString() : null);
  return { title, start, len: +(s('lengthSeconds') || 0), upcoming: /"isUpcoming":true/.test(html) };
}
const zurich = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function ytMatch(v, g) {   // v: a stream (title, and start time and length when its page could be read); g: a game (date YYYY-MM-DD, time HH:MM)
  const td = v.title.match(/(\d\d)\.(\d\d)\.(\d{4})/);
  if (td && `${td[3]}-${td[2]}-${td[1]}` !== g.date) return null;
  if (!v.start) return td ? 0 : null;   // page not readable: a date in the title is enough
  if (!g.date || (!v.upcoming && v.len < 120)) return null;
  const [d, t] = zurich.format(new Date(v.start)).split(' ');
  if (d !== g.date) return null;
  const min = s => +s.slice(0, 2) * 60 + +s.slice(3, 5), off = min(t) - min(g.time || '00:00');
  return g.time && (off < -45 || off > 120) ? null : min(t);
}
async function clubVideos() {
  const known = new Set([...sched.map(g => g.yt), ...Object.values(CLUB_VIDEOS)].filter(Boolean));
  for (const ch of YT_CHANNELS) {
    try {
      const need = sched.filter(g => !g.yt && CODE[g.home.id] === ch.team);
      if (!need.length) continue;
      // the channel's Live tab lists each stream's id and title (in the same order); only league games are opened
      const page = await get(ch.url, YT_HDR);
      const cid = [...page.matchAll(/"contentId":"([A-Za-z0-9_-]{11})"/g)].map(m => m[1]);
      const ttl = [...page.matchAll(/"lockupMetadataViewModel":\{"title":\{"content":"((?:[^"\\]|\\.)*)"/g)].map(m => ytDec(JSON.parse(`"${m[1]}"`)));
      const list = cid.length && cid.length === ttl.length ? cid.map((id, i) => ({ id, title: ttl[i] })) : ytIds(page).map(id => ({ id, title: '' }));
      const ids = list.filter(x => !known.has(x.id) && (!x.title || (ch.keep.test(x.title) && !/cup|coppa|\bU\d\d/i.test(x.title)))).slice(0, 25);
      const vids = [];let diag = '';
      for (const x of ids) {
        let v = { title: x.title, start: null, len: 0, upcoming: false };
        try { const h = await get(`https://www.youtube.com/watch?v=${x.id}`, YT_HDR), w = ytInfo(h);
          if (w.start) v = { ...w, title: x.title || w.title }; else if (!diag) diag = `stream page without times (${h.length} characters${/not a bot/i.test(h) ? ', bot check' : ''}${/consent/i.test(h.slice(0, 5000)) ? ', cookie page' : ''})`;
        } catch (e) { if (!diag) diag = 'stream page not read: ' + e.message; }
        if (ch.keep.test(v.title) && !/cup|coppa|\bU\d\d/i.test(v.title)) vids.push({ id: x.id, ...v });
        await sleep(300);
      }
      if (diag) console.log(`${ch.team} channel: ${diag}.`);
      for (const g of need) {
        const hit = vids.map(v => ({ v, t: ytMatch(v, g) })).filter(x => x.t != null).sort((a, b) => a.t - b.t)[0];
        if (hit) { g.yt = hit.v.id; known.add(hit.v.id); console.log(`Video from the ${ch.team} channel: ${g.date} ${ch.team}-${CODE[g.away.id]} → ${hit.v.id} (${hit.v.title})`); }
      }
      console.log(`${ch.team} channel: ${ids.length} new streams read, ${vids.length} league games among them.`);
    } catch (e) { console.log(`${ch.team} channel not read (${e.message}); no new videos from it.`); }
  }
}
await clubVideos();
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
  787: ['Bellinzona', 46.192, 9.017, 44],
};
const ti = new Map(ids.map((t, i) => [t.id, i]));
const isPO = g => /play-?off/i.test(g.phase);

const fixtures = sched.map(g => ({ date: g.date, time: g.time, day: g.day, h: ti.get(g.home.id), a: ti.get(g.away.id), hs: g.hs, as: g.as,
  ls: g.ls, yt: g.yt, ...(QS.has(g.bp) && g.hs != null ? { q: QS.get(g.bp) } : {}), ...(isPO(g) ? { po: 1 } : {}) }));
const games = sched.filter(g => g.hs != null).map(g => ({ date: g.date, day: g.day, phase: g.phase, h: ti.get(g.home.id), a: ti.get(g.away.id), hs: g.hs, as: g.as }))
  .sort((a, b) => a.date.localeCompare(b.date));

writeFileSync('dash.json', JSON.stringify({
  asof: new Date().toISOString().slice(0, 10), schedule: used, holdings,
  teams: ids.map(t => t.name), tcode: ids.map(code), tid: ids.map(t => t.id), city: ids.map(t => CITY[t.id] || null),
  total: fixtures.filter(f => !f.po).length, games, fixtures,
}));
const csv = rows => [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(v => v == null ? '' : /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v).join(','))].join('\n') + '\n';
writeFileSync('games.csv', csv(sched.map(g => ({ game: g.no, date: g.date, time: g.time, phase: g.phase, round: g.day,
  home: ids[ti.get(g.home.id)].name, away: ids[ti.get(g.away.id)].name, home_score: g.hs, away_score: g.as, video: g.yt ? `https://www.youtube.com/watch?v=${g.yt}` : '' }))));
console.log(`Schedule: ${sched.length} games, ${games.length} played, ${ids.length} teams, ${sched.filter(g => g.yt).length} with a video link.`);

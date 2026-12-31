// Writes seasons/dash-players.json: for every player of the past seasons, her points and 3-pointers made per game and her best game,
// shown next to this season's games in the player popup. Run by hand after a past season was rebuilt (build-season.yml does it).
// Keyed by basketplan person id. Averages: the player's season totals ÷ her games (as in the popup); best game: from the score sheets.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
const out = {}, r = v => Math.round(v * 1000) / 1000;
for (const s of readdirSync('seasons').filter(f => existsSync(`seasons/${f}/dash.json`)).sort()) {
  const d = JSON.parse(readFileSync(`seasons/${s}/dash.json`, 'utf8')), P = JSON.parse(readFileSync(`seasons/${s}/players.json`, 'utf8')).players;
  const best = new Map();   // id -> [best points, best 3-pointers made]
  for (const f of d.fixtures) for (const side of f.pb || []) for (const [id, pts, p3] of side) { const b = best.get(id) || [0, 0]; best.set(id, [Math.max(b[0], pts), Math.max(b[1], p3)]); }
  const per = new Map(); for (const p of P) if (p.sg) per.set(p.id, [...(per.get(p.id) || []), p]);
  for (const [id, L] of per) {
    // two teams in one season: all her games together, in the colour of the team she played most for
    const n = L.reduce((t, p) => t + p.sg, 0), sum = k => L.reduce((t, p) => t + p[k], 0), main = L.slice().sort((a, b) => b.sg - a.sg)[0];
    (out[id] ||= []).push({ s, c: d.tcode[d.tid.indexOf(main.tid)], n, a: { pts: r(sum('pts') / n), p3: r(sum('p3') / n) }, x: { pts: (best.get(id) || [0, 0])[0], p3: (best.get(id) || [0, 0])[1] } });
  }
}
writeFileSync('seasons/dash-players.json', JSON.stringify(out));
console.log('seasons/dash-players.json:', Object.keys(out).length, 'players');

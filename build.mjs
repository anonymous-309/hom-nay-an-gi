// Từ data/merchants.json + categories.json, tạo dữ liệu gọn cho trang web:
//   docs/data/index.json      danh sách quán (để lọc + quay)
//   docs/data/menu/NN.json    món ăn, chia 64 file nhỏ, trang chỉ tải file của quán trúng thưởng
import fs from 'node:fs/promises';

const ROOT = new URL('./', import.meta.url);
const readJson = async (p, d) => { try { return JSON.parse(await fs.readFile(new URL(p, ROOT), 'utf8')); } catch { return d; } };
const db = await readJson('data/merchants.json', { merchants: {} });
const { categories } = await readJson('categories.json', { categories: [] });
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY = 86400000;

const cats = categories.map(c => ({ name: c.name, kw: c.keywords.map(k => k.toLowerCase().normalize('NFC')) }));
const classify = text => { const t = ' ' + text.toLowerCase().normalize('NFC') + ' '; for (const c of cats) if (c.kw.some(k => t.includes(k))) return c.name; return ''; };
const GENERIC = new Set(['Cơm', 'Bún - miến', 'Mì', 'Món bò', 'Món gà', 'Món heo']);
const minutes = h => (h || '').split(' ').reduce((a, seg) => { const m = seg.match(/(\d+):(\d+)-(\d+):(\d+)/); if (!m) return a; const x = +m[1] * 60 + +m[2]; let y = +m[3] * 60 + +m[4]; if (y <= x) y += 1440; return a + (y - x); }, 0);
const NON_MEAL = /^(Cà Phê|Trà|Tráng miệng|Bánh Ngọt|Sinh Tố|Trà Sữa|Kem|Nước Ép|Trái Cây|Đồ Uống)$/i;
const hash = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 64; };

const list = [];
const shards = Array.from({ length: 64 }, () => ({}));
let skipped = 0;
for (const m of Object.values(db.merchants)) {
  const gone = m.lastSeen && db.listRefreshedAt && Date.parse(db.listRefreshedAt) - Date.parse(m.lastSeen) > 21 * DAY;
  if (m.drinkOnly || !m.fetchedAt || !m.dishes || gone) { skipped++; continue; }
  const weekMin = DAYS.reduce((s, d) => s + minutes(m.week?.[d]), 0);
  if (m.dishes.length < 2 || weekMin < 7 * 60 || NON_MEAL.test((m.cuisine || '').split(',')[0].trim())) { skipped++; continue; }

  // phân loại từng món, rồi gắn nhãn cho quán theo các nhóm món xuất hiện nhiều
  const count = {};
  const dishes = m.dishes.map(d => { const c = classify(d.n); if (c) count[c] = (count[c] || 0) + 1; return [d.n, d.p, c]; });
  const byName = classify(m.name + ' ' + (m.cuisine || ''));
  if (byName) count[byName] = (count[byName] || 0) + 3;
  const tags = Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const specific = tags.filter(t => !GENERIC.has(t));
  const finalTags = [...specific.slice(0, 4), ...tags.filter(t => GENERIC.has(t)).slice(0, 2)];

  const s = hash(m.id);
  shards[s][m.id] = dishes.slice(0, 15);
  const v = Object.values(m.week || {});
  list.push({
    id: m.id, n: m.name, c: m.cuisine || '', a: m.area || '', w: m.ward || '',
    r: m.rating ?? null, v: m.votes ?? null,
    ...(v.every(x => x === v[0]) ? { h: v[0] || '-' } : { wk: m.week }),
    t: finalTags, u: m.url, s,
  });
}
list.sort((a, b) => (b.v || 0) - (a.v || 0));
await fs.mkdir(new URL('docs/data/menu/', ROOT), { recursive: true });
await fs.writeFile(new URL('docs/data/index.json', ROOT), JSON.stringify({
  updated: new Date().toISOString(),
  total: list.length,
  categories: cats.map(c => c.name),
  restaurants: list,
}));
for (let i = 0; i < 64; i++) await fs.writeFile(new URL(`docs/data/menu/${String(i).padStart(2, '0')}.json`, ROOT), JSON.stringify(shards[i]));
console.log(`Xuất ${list.length} quán ra trang web (bỏ ${skipped} quán: chỉ bán nước, chưa có chi tiết, đóng cửa lâu…)`);

// Cào quán GrabFood theo nhiều điểm (config.json), lưu dần vào data/merchants.json.
// Mỗi lần chạy làm tối đa budgetMinutes phút rồi dừng, lần sau làm tiếp từ chỗ dở.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const ROOT = new URL('./', import.meta.url);
const readJson = async (p, d) => { try { return JSON.parse(await fs.readFile(new URL(p, ROOT), 'utf8')); } catch { return d; } };
const cfg = await readJson('config.json');
const DB_PATH = new URL('data/merchants.json', ROOT);
const db = await readJson('data/merchants.json', { listRefreshedAt: null, merchants: {} });
await fs.mkdir(new URL('data/', ROOT), { recursive: true });

const START = Date.now();
const BUDGET = (cfg.budgetMinutes ?? 320) * 60000;
const timeLeft = () => BUDGET - (Date.now() - START);
const DAY = 86400000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const save = async () => fs.writeFile(DB_PATH, JSON.stringify(db));

// Lưu dữ liệu lên repo giữa chừng (khi chạy trên GitHub Actions), để trang có quán sớm
import { execSync } from 'node:child_process';
let lastCheckpoint = Date.now();
async function checkpoint(force = false) {
  if (!process.env.GITHUB_ACTIONS) return;
  if (!force && Date.now() - lastCheckpoint < 20 * 60000) return;
  lastCheckpoint = Date.now();
  await save();
  try {
    const sh = c => execSync(c, { cwd: new URL('.', ROOT).pathname, stdio: 'pipe' }).toString();
    sh('node build.mjs');
    sh('git config user.name "github-actions[bot]" && git config user.email "41898283+github-actions[bot]@users.noreply.github.com"');
    sh('git add data/merchants.json docs/data');
    if (sh('git status --porcelain data docs/data').trim()) {
      sh(`git commit -m "Lưu giữa chừng: ${Object.values(db.merchants).filter(m => m.fetchedAt).length} quán có chi tiết"`);
      sh('git pull --rebase -X ours || true');
      sh('git push');
      log('Đã lưu giữa chừng lên repo');
    }
  } catch (e) { log('Lưu giữa chừng lỗi:', e.message.slice(0, 200)); }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
const page = await ctx.newPage();

async function setLocation(pt) {
  const loc = { latitude: pt.lat, longitude: pt.lng, address: pt.name, countryCode: 'VN', isAccurate: true,
    addressDetail: '', noteToDriver: '', city: 'Ho Chi Minh City', cityID: 2, displayAddress: pt.name };
  const value = encodeURIComponent(JSON.stringify(loc));
  await ctx.addCookies([
    { name: 'location', value, domain: '.grab.com', path: '/' },
    { name: 'location', value, url: 'https://food.grab.com' },
  ]);
}

const DRINK = /^(Trà Sữa|Trà|Cà Phê|Nước Ép|Sinh Tố|Đồ Uống|Cà Phê - Trà - Sinh Tố - Nước Ép|Trà Xanh Matcha|Sữa Chua|Bánh Ngọt|Kem|Chè|Tráng miệng|Bạc Xỉu|Trà Chanh)$/i;
const isDrinkOnly = c => { const t = (c || '').split(/,\s*/).filter(Boolean); return t.length > 0 && t.every(x => DRINK.test(x.trim())); };

async function listAt(pt) {
  await setLocation(pt);
  await page.goto('https://food.grab.com/vn/vi/restaurants', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(4000);
  let last = 0, stable = 0;
  for (let i = 0; i < 45 && stable < 3; i++) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight - 1200));
    await sleep(500);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await sleep(2500);
    const n = await page.locator('a[href*="/restaurant/"]').count();
    stable = n === last ? stable + 1 : 0;
    last = n;
  }
  return page.evaluate(() => {
    const seen = new Map();
    for (const a of document.querySelectorAll('a[href*="/restaurant/"]')) {
      const url = a.href.split('?')[0];
      const id = url.split('/').pop();
      const lines = a.innerText.split('\n').map(s => s.trim()).filter(s => s && s !== 'Promo');
      if (!lines.length) continue;
      let km = null; const cu = [];
      for (const s of lines.slice(1)) {
        if (/^\d(\.\d)?$/.test(s)) continue;
        if (/km|phút/.test(s)) { const m = s.match(/([\d,]+) km/); if (m) km = +m[1].replace(',', '.'); continue; }
        cu.push(s);
      }
      const prev = seen.get(id);
      if (!prev || prev.n < lines.length) seen.set(id, { id, url, name: lines[0], cuisine: cu.join(', '), km, n: lines.length });
    }
    return [...seen.values()];
  });
}

// ---------- 1) Làm mới danh sách quán (mỗi listRefreshDays ngày) ----------
const needList = !db.listRefreshedAt || Object.keys(db.merchants).length === 0 || Date.now() - Date.parse(db.listRefreshedAt) > (cfg.listRefreshDays ?? 7) * DAY;
if (needList) {
  const runStart = new Date().toISOString();
  const pts = process.env.DEBUG_POINTS ? cfg.points.slice(0, +process.env.DEBUG_POINTS) : cfg.points;
  for (const [pi, pt] of pts.entries()) {
    if (timeLeft() < 30 * 60000) { log('Hết giờ khi đang làm danh sách, lần sau làm tiếp'); break; }
    try {
      const cards = await listAt(pt);
      if (!cards.length) {
        const info = await page.evaluate(() => ({ url: location.href, title: document.title, text: document.body.innerText.slice(0, 300).replace(/\s+/g, ' ') }));
        log('Trang trống:', JSON.stringify(info));
        await page.screenshot({ path: new URL(`debug-${pi + 1}.png`, ROOT).pathname, fullPage: false }).catch(() => {});
      }
      log(`Điểm ${pi + 1}/${cfg.points.length} ${pt.area} - ${pt.name}: ${cards.length} quán`);
      for (const c of cards) {
        const m = db.merchants[c.id] ??= { id: c.id };
        m.url = c.url;
        m.lastSeen = runStart;
        if (!m.name) m.name = c.name;
        if (isDrinkOnly(c.cuisine)) m.drinkOnly = true; else delete m.drinkOnly;
        // gán khu vực theo điểm cào gần nhất
        if (m.km == null || (c.km != null && c.km < m.km) || m.pointIdx == null) {
          m.km = c.km; m.pointIdx = pi; m.area = pt.area;
        }
      }
      await save();
      await checkpoint();
    } catch (e) { log('Lỗi khi đọc danh sách ở', pt.name, e.message); }
  }
  const seenNow = Object.values(db.merchants).filter(m => m.lastSeen === runStart).length;
  if (seenNow > 0 && timeLeft() >= 30 * 60000) db.listRefreshedAt = runStart;
  if (seenNow === 0) log('KHÔNG đọc được quán nào ở mọi điểm: có thể Grab đang chặn. Xem ảnh debug-*.png trong Artifacts của lượt chạy.');
  await save();
  await checkpoint(true);
}

// ---------- 2) Đọc chi tiết từng quán: rating, số đánh giá, địa chỉ, giờ mở cửa, menu ----------
const to24 = s => { const m = s.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i); if (!m) return null; let h = +m[1]; const ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return String(h).padStart(2, '0') + ':' + m[2]; };
const conv = v => { if (!v || /closed/i.test(v)) return ''; return v.split(/[,;]/).map(seg => { const [a, b] = seg.split('-'); const x = to24(a || ''), y = to24(b || ''); return x && y ? x + '-' + y : null; }).filter(Boolean).join(' '); };
const clean = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s\-()\/&,.+'%]/gu, '').replace(/\s+/g, ' ').trim();
const SKIP_CAT = /topping|món thêm|thêm|add[- ]?on|đồ uống|nước|drink|giải khát|beverage|trà|cà phê|coffee|tea|gia vị|sauce/i;
const DRINK_ITEM = /^(nước|trà|cà phê|sinh tố|ép |coca|pepsi|sprite|7up|bia|soda)/i;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const wardOf = s => { const m = String(s || '').match(/(?:^|,\s*)(?:P\.|Phường|Ph\.)\s*([^,]+)/i); return m ? clean(m[1]).replace(/^\s*/, '') : ''; };

const stale = cfg.detailRefreshDays ?? 14;
const queue = Object.values(db.merchants)
  .filter(m => !m.drinkOnly && (!m.fetchedAt || Date.now() - Date.parse(m.fetchedAt) > stale * DAY))
  .sort((a, b) => (a.fetchedAt ? Date.parse(a.fetchedAt) : 0) - (b.fetchedAt ? Date.parse(b.fetchedAt) : 0));
log(`Tổng ${Object.keys(db.merchants).length} quán, cần đọc chi tiết ${queue.length} quán`);

await page.goto('https://food.grab.com/vn/vi/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(3000);
let done = 0, blockedInRow = 0;
for (let i = 0; i < queue.length && timeLeft() > 5 * 60000;) {
  const m = queue[i];
  const pt = cfg.points[m.pointIdx ?? 0] || cfg.points[0];
  const res = await page.evaluate(async ({ id, lat, lng }) => {
    try {
      const r = await fetch(`https://portal.grab.com/foodweb/guest/v2/merchants/${id}?latlng=${lat},${lng}`, {
        credentials: 'include', headers: { 'x-country-code': 'VN', 'x-gfc-country': 'VN', 'accept-language': 'vi' } });
      return { status: r.status, body: r.ok ? await r.json() : null };
    } catch { return { status: 0, body: null }; }
  }, { id: m.id, lat: pt.lat, lng: pt.lng });

  if (res.status === 429 || res.status === 0 || res.status === 403) {
    blockedInRow++;
    if (blockedInRow >= 20) { log('Bị chặn quá lâu, dừng lượt này. Lần chạy sau sẽ làm tiếp.'); break; }
    log(`Bị giới hạn (${res.status}), nghỉ 45 giây…`);
    await sleep(45000);
    if (blockedInRow % 5 === 0) { await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {}); await sleep(3000); }
    continue;
  }
  blockedInRow = 0;
  const mc = res.body?.merchant;
  if (mc) {
    const oh = mc.openingHours || {};
    const dishes = [];
    for (const cat of mc.menu?.categories || []) {
      if (SKIP_CAT.test(cat.name || '')) continue;
      for (const it of cat.items || []) {
        const n = clean(it.name).slice(0, 60).trim();
        const p = it.priceInMinorUnit || 0;
        if (!it.available || p < 20000 || DRINK_ITEM.test(n) || dishes.some(x => x.n === n)) continue;
        dishes.push({ n, p });
      }
    }
    Object.assign(m, {
      name: clean(mc.name || m.name),
      cuisine: clean(mc.cuisine || '').replace(/,(?=\S)/g, ', '),
      rating: mc.rating ? Math.round(mc.rating * 10) / 10 : null,
      votes: mc.voteCount ?? null,
      address: clean(mc.address?.combined_address || ''),
      ward: wardOf(mc.address?.street || mc.address?.combined_address),
      week: Object.fromEntries(DAYS.map(d => [d, conv(oh[d])])),
      dishes: dishes.slice(0, 25),
      fetchedAt: new Date().toISOString(),
    });
  } else {
    m.fetchedAt = new Date().toISOString();
    m.missing = (m.missing || 0) + 1;
  }
  done++; i++;
  if (done % 25 === 0) { await save(); log(`Đã đọc ${done} quán, còn khoảng ${Math.round(timeLeft() / 60000)} phút`); await checkpoint(); }
  await sleep(cfg.delayMs ?? 4000);
}
await save();
await browser.close();
const left = Object.values(db.merchants).filter(m => !m.drinkOnly && !m.fetchedAt).length;
log(`Xong lượt này: đọc ${done} quán. Còn ${left} quán chưa có chi tiết.`);

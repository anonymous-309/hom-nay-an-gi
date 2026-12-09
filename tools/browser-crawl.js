// Script cào chạy NGAY TRONG trình duyệt, ở tab https://food.grab.com/vn/vi/ (IP Việt Nam, không bị chặn).
// Cần window.__CRAWL_CONFIG = nội dung config.json trước khi chạy.
// Tiến độ: window.__crawl  ·  Dừng: window.__crawl.stop = true  ·  Xuất: window.__crawlExport()
(() => {
  if (window.__crawl && !['finished', 'stopped'].includes(window.__crawl.phase)) return 'already running';
  const CFG = window.__CRAWL_CONFIG || {};
  const DAY = 86400000;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const st = window.__crawl = { phase: 'start', point: 0, points: 0, done: 0, queue: 0, blocked: 0, log: [], stop: false };
  const log = m => { st.log.push(new Date().toLocaleTimeString('vi-VN') + ' ' + m); if (st.log.length > 300) st.log.shift(); };

  // ---- lưu trữ IndexedDB (tắt tab vẫn giữ tiến độ) ----
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('hnag', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const load = async () => { const d = await idb(); return new Promise(res => { const g = d.transaction('kv').objectStore('kv').get('db'); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); }); };
  const save = async db => { const d = await idb(); return new Promise(res => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(db, 'db'); t.oncomplete = res; t.onerror = res; }); };
  window.__crawlLoad = load;
  window.__crawlExport = async (name = 'merchants.json') => {
    const db = await load();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    return Object.keys(db?.merchants || {}).length;
  };

  // ---- lưới điểm từ các khu vực ----
  const step = (CFG.gridStepKm ?? 1) / 111;
  const POINTS = [];
  for (const a of CFG.areas || []) {
    const lngStep = step / Math.cos((a.latMin + a.latMax) / 2 * Math.PI / 180);
    for (let lat = a.latMin; lat <= a.latMax + 1e-9; lat += step)
      for (let lng = a.lngMin; lng <= a.lngMax + 1e-9; lng += lngStep)
        POINTS.push({ area: a.area, lat: +lat.toFixed(5), lng: +lng.toFixed(5) });
  }
  st.points = POINTS.length;

  const HDR = { 'content-type': 'application/json', 'x-country-code': 'VN', 'x-gfc-country': 'VN', 'accept-language': 'vi' };
  const to24 = s => { const m = s.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i); if (!m) return null; let h = +m[1]; const ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return String(h).padStart(2, '0') + ':' + m[2]; };
  const conv = v => { if (!v || /closed/i.test(v)) return ''; return v.split(/[,;]|\s(?=\d{1,2}:\d{2}\s*-)/).map(seg => { const [a, b] = seg.split('-'); const x = to24(a || ''), y = to24(b || ''); return x && y ? x + '-' + y : null; }).filter(Boolean).join(' '); };
  const clean = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s\-()\/&,.+'%]/gu, '').replace(/\s+/g, ' ').trim();
  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const DRINK = /^(Trà Sữa|Trà|Cà Phê|Nước Ép|Sinh Tố|Đồ Uống|Cà Phê - Trà - Sinh Tố - Nước Ép|Coffee - Tea - Juice|Trà Xanh Matcha|Sữa Chua|Bánh Ngọt|Kem|Chè|Tráng miệng|Bạc Xỉu|Trà Chanh|Milk Tea|Coffee|Tea|Juice|Dessert|Bakery)$/i;
  const isDrinkOnly = t => t.length > 0 && t.every(x => DRINK.test(x.trim()));

  async function call(fn) {
    for (let tries = 0; tries < 40 && !st.stop; tries++) {
      let status = 0, body = null;
      try { const r = await fn(); status = r.status; body = r.ok ? await r.json() : null; } catch { status = 0; }
      if (status === 429 || status === 0 || status === 403) { st.blocked++; log(`Bị giới hạn (${status}), nghỉ 45 giây`); await sleep(45000); continue; }
      return body;
    }
    return null;
  }

  (async () => {
    const db = (await load()) || { listRefreshedAt: null, merchants: {} };

    // 1) DANH SÁCH: gọi API tìm kiếm ở từng điểm lưới (mỗi điểm tối đa 250 quán gần nhất)
    const needList = CFG.forceList || !db.listRefreshedAt || !Object.keys(db.merchants).length || Date.now() - Date.parse(db.listRefreshedAt) > (CFG.listRefreshDays ?? 7) * DAY;
    if (needList) {
      st.phase = 'list';
      const runStart = new Date().toISOString();
      const startAt = db.listProgress?.runStart && Date.now() - Date.parse(db.listProgress.runStart) < 2 * DAY ? db.listProgress.next : 0;
      const rs = startAt ? db.listProgress.runStart : runStart;
      for (let pi = startAt; pi < POINTS.length && !st.stop; pi++) {
        const pt = POINTS[pi]; st.point = pi + 1;
        let got = 0;
        for (let off = 0; off < 260 && !st.stop; off += 32) {
          const j = await call(() => fetch('https://portal.grab.com/foodweb/guest/v2/search', { method: 'POST', credentials: 'include', headers: HDR,
            body: JSON.stringify({ latlng: `${pt.lat},${pt.lng}`, keyword: '', offset: off, pageSize: 32, countryCode: 'VN' }) }));
          const list = j?.searchResult?.searchMerchants || [];
          for (const s of list) {
            const b = s.merchantBrief || {};
            const m = db.merchants[s.id] ??= { id: s.id };
            const cu = (b.cuisine || []).map(clean);
            m.name = clean(s.address?.name || b.displayInfo?.primaryText || m.name);
            m.cuisine = cu.join(', ');
            m.rating = b.rating ? Math.round(b.rating * 10) / 10 : (m.rating ?? null);
            m.votes = b.vote_count ?? m.votes ?? null;
            if (b.openHours) m.week = Object.fromEntries(DAYS.map(d => [d, conv(b.openHours[d])]));
            m.lastSeen = rs;
            if (isDrinkOnly(cu)) m.drinkOnly = true; else delete m.drinkOnly;
            const km = b.distanceInKm;
            if (km != null && (m.km == null || km < m.km || m.lastSeen !== rs)) { m.km = Math.round(km * 100) / 100; m.area = pt.area; m.lat = pt.lat; m.lng = pt.lng; }
            got++;
          }
          if (list.length < 32) break;
          await sleep(CFG.searchDelayMs ?? 1500);
        }
        db.listProgress = { runStart: rs, next: pi + 1 };
        log(`Điểm ${pi + 1}/${POINTS.length} (${pt.area}): ${got} quán · tổng ${Object.keys(db.merchants).length}`);
        await save(db);
      }
      if (!st.stop) { db.listRefreshedAt = rs; delete db.listProgress; }
      await save(db);
    }

    // 2) CHI TIẾT: menu + địa chỉ/phường của từng quán (chậm, 4 giây/quán)
    st.phase = 'detail';
    const SKIP_CAT = /topping|món thêm|thêm|add[- ]?on|đồ uống|nước|drink|giải khát|beverage|trà|cà phê|coffee|tea|gia vị|sauce/i;
    const DRINK_ITEM = /^(nước|trà|cà phê|sinh tố|ép |coca|pepsi|sprite|7up|bia|soda)/i;
    const wardOf = s => { const m = String(s || '').match(/(?:^|,\s*)(?:P\.|Phường|Ph\.)\s*([^,]+)/i); return m ? clean(m[1]) : ''; };
    const queue = Object.values(db.merchants)
      .filter(m => !m.drinkOnly && (!m.fetchedAt || Date.now() - Date.parse(m.fetchedAt) > (CFG.detailRefreshDays ?? 14) * DAY))
      .sort((a, b) => (a.fetchedAt ? Date.parse(a.fetchedAt) : 0) - (b.fetchedAt ? Date.parse(b.fetchedAt) : 0) || (b.votes || 0) - (a.votes || 0));
    st.queue = queue.length;
    log(`Tổng ${Object.keys(db.merchants).length} quán, cần đọc menu ${queue.length} quán`);
    for (const m of queue) {
      if (st.stop) break;
      const j = await call(() => fetch(`https://portal.grab.com/foodweb/guest/v2/merchants/${m.id}?latlng=${m.lat ?? 10.7725},${m.lng ?? 106.698}`, { credentials: 'include', headers: HDR }));
      const mc = j?.merchant;
      if (mc) {
        const dishes = [];
        for (const cat of mc.menu?.categories || []) {
          if (SKIP_CAT.test(cat.name || '')) continue;
          for (const it of cat.items || []) {
            const n = clean(it.name).slice(0, 60).trim(), p = it.priceInMinorUnit || 0;
            if (!it.available || p < 20000 || DRINK_ITEM.test(n) || dishes.some(x => x.n === n)) continue;
            dishes.push({ n, p });
          }
        }
        const oh = mc.openingHours || {};
        Object.assign(m, {
          name: clean(mc.name || m.name),
          cuisine: clean(mc.cuisine || m.cuisine || '').replace(/,(?=\S)/g, ', '),
          rating: mc.rating ? Math.round(mc.rating * 10) / 10 : m.rating,
          votes: mc.voteCount ?? m.votes,
          address: clean(mc.address?.combined_address || ''),
          ward: wardOf(mc.address?.street || mc.address?.combined_address),
          week: Object.fromEntries(DAYS.map(d => [d, conv(oh[d])])),
          dishes: dishes.slice(0, 25),
          url: 'https://food.grab.com/vn/vi/restaurant/' + encodeURIComponent((mc.name || 'quan').toLowerCase().replace(/\s+/g, '-')) + '-delivery/' + m.id,
          fetchedAt: new Date().toISOString(),
        });
      } else if (!st.stop) { m.fetchedAt = new Date().toISOString(); m.missing = (m.missing || 0) + 1; }
      st.done++;
      if (st.done % 20 === 0) { await save(db); log(`Đã đọc menu ${st.done}/${queue.length}`); }
      await sleep(CFG.delayMs ?? 4000);
    }
    await save(db);
    st.phase = st.stop ? 'stopped' : 'finished';
    log(`Xong lượt: đọc menu ${st.done} quán.`);
  })();
  return 'started';
})();

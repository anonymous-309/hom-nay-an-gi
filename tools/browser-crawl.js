// Script cào chạy NGAY TRONG trình duyệt, ở tab food.grab.com (IP Việt Nam, không bị chặn).
// Cách dùng: mở https://food.grab.com/vn/vi/ , dán toàn bộ file này vào Console (hoặc để Claude chạy),
// sửa CONFIG nếu cần. Tiến độ: window.__crawl. Xuất file: window.__crawlExport() -> tải về merchants.json
(() => {
  const CONFIG = window.__CRAWL_CONFIG || {};
  const POINTS = CONFIG.points || [];
  const DELAY = CONFIG.delayMs ?? 4000;
  const LIST_DAYS = CONFIG.listRefreshDays ?? 7;
  const DETAIL_DAYS = CONFIG.detailRefreshDays ?? 14;
  const DAY = 86400000;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const st = window.__crawl = { phase: 'start', point: 0, done: 0, queue: 0, blocked: 0, log: [], stop: false };
  const log = m => { st.log.push(new Date().toLocaleTimeString('vi-VN') + ' ' + m); if (st.log.length > 200) st.log.shift(); };

  // ---- lưu trữ IndexedDB ----
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('hnag', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const load = async () => { const d = await idb(); return new Promise(res => { const g = d.transaction('kv').objectStore('kv').get('db'); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); }); };
  const save = async db => { const d = await idb(); return new Promise(res => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(db, 'db'); t.oncomplete = res; t.onerror = res; }); };

  window.__crawlExport = async (name = 'merchants.json') => {
    const db = await load();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    return Object.keys(db?.merchants || {}).length;
  };
  window.__crawlImport = async obj => { await save(obj); return Object.keys(obj.merchants || {}).length; };

  const setLoc = pt => {
    const loc = { latitude: pt.lat, longitude: pt.lng, address: pt.name, countryCode: 'VN', isAccurate: true, addressDetail: '', noteToDriver: '', city: 'Ho Chi Minh City', cityID: 2, displayAddress: pt.name };
    const v = encodeURIComponent(JSON.stringify(loc));
    document.cookie = 'location=' + v + '; path=/';
    document.cookie = 'location=' + v + '; path=/; domain=.grab.com';
    document.cookie = 'location=' + v + '; path=/; domain=food.grab.com';
  };
  const DRINK = /^(Trà Sữa|Trà|Cà Phê|Nước Ép|Sinh Tố|Đồ Uống|Cà Phê - Trà - Sinh Tố - Nước Ép|Trà Xanh Matcha|Sữa Chua|Bánh Ngọt|Kem|Chè|Tráng miệng|Bạc Xỉu|Trà Chanh)$/i;
  const isDrinkOnly = c => { const t = (c || '').split(/,\s*/).filter(Boolean); return t.length > 0 && t.every(x => DRINK.test(x.trim())); };

  async function listAt(pt) {
    setLoc(pt);
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-3000px;top:0;width:1200px;height:900px';
    f.src = '/vn/vi/restaurants?_=' + Date.now();
    document.body.appendChild(f);
    await new Promise(r => { f.onload = r; setTimeout(r, 30000); });
    await sleep(4000);
    const w = f.contentWindow, d = f.contentDocument;
    let last = 0, stable = 0;
    for (let i = 0; i < 45 && stable < 3 && !st.stop; i++) {
      w.scrollTo(0, d.body.scrollHeight - 1200); await sleep(500);
      w.scrollTo(0, d.body.scrollHeight); await sleep(2500);
      const n = d.querySelectorAll('a[href*="/restaurant/"]').length;
      stable = n === last ? stable + 1 : 0; last = n;
    }
    const seen = new Map();
    for (const a of d.querySelectorAll('a[href*="/restaurant/"]')) {
      const url = a.href.split('?')[0], id = url.split('/').pop();
      const lines = a.innerText.split('\n').map(s => s.trim()).filter(s => s && s !== 'Promo');
      if (!lines.length) continue;
      let km = null; const cu = [];
      for (const s of lines.slice(1)) {
        if (/^\d(\.\d)?$/.test(s)) continue;
        if (/km|phút/.test(s)) { const m = s.match(/([\d,]+) km/); if (m) km = +m[1].replace(',', '.'); continue; }
        cu.push(s);
      }
      const prev = seen.get(id);
      if (!prev || prev.n < lines.length) seen.set(id, { id, url, name: lines[0], cuisine: cu.join(', '), km, n: lines.length, title: d.title });
    }
    f.remove();
    return [...seen.values()];
  }

  const to24 = s => { const m = s.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i); if (!m) return null; let h = +m[1]; const ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return String(h).padStart(2, '0') + ':' + m[2]; };
  const conv = v => { if (!v || /closed/i.test(v)) return ''; return v.split(/[,;]/).map(seg => { const [a, b] = seg.split('-'); const x = to24(a || ''), y = to24(b || ''); return x && y ? x + '-' + y : null; }).filter(Boolean).join(' '); };
  const clean = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s\-()\/&,.+'%]/gu, '').replace(/\s+/g, ' ').trim();
  const SKIP_CAT = /topping|món thêm|thêm|add[- ]?on|đồ uống|nước|drink|giải khát|beverage|trà|cà phê|coffee|tea|gia vị|sauce/i;
  const DRINK_ITEM = /^(nước|trà|cà phê|sinh tố|ép |coca|pepsi|sprite|7up|bia|soda)/i;
  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const wardOf = s => { const m = String(s || '').match(/(?:^|,\s*)(?:P\.|Phường|Ph\.)\s*([^,]+)/i); return m ? clean(m[1]) : ''; };

  (async () => {
    const db = (await load()) || { listRefreshedAt: null, merchants: {} };
    // 1) danh sách
    const needList = !db.listRefreshedAt || !Object.keys(db.merchants).length || Date.now() - Date.parse(db.listRefreshedAt) > LIST_DAYS * DAY || CONFIG.forceList;
    if (needList) {
      st.phase = 'list';
      const runStart = new Date().toISOString();
      for (const [pi, pt] of POINTS.entries()) {
        if (st.stop) break;
        st.point = pi + 1;
        try {
          const cards = await listAt(pt);
          log(`Điểm ${pi + 1}/${POINTS.length} ${pt.area} - ${pt.name}: ${cards.length} quán`);
          for (const c of cards) {
            const m = db.merchants[c.id] ??= { id: c.id };
            m.url = c.url; m.lastSeen = runStart; if (!m.name) m.name = c.name;
            if (isDrinkOnly(c.cuisine)) m.drinkOnly = true; else delete m.drinkOnly;
            if (m.km == null || (c.km != null && c.km < m.km) || m.pointIdx == null) { m.km = c.km; m.pointIdx = pi; m.area = pt.area; }
          }
          await save(db);
        } catch (e) { log('Lỗi danh sách ' + pt.name + ': ' + e.message); }
      }
      if (!st.stop && Object.values(db.merchants).some(m => m.lastSeen === runStart)) db.listRefreshedAt = runStart;
      await save(db);
    }
    // 2) chi tiết
    st.phase = 'detail';
    const queue = Object.values(db.merchants)
      .filter(m => !m.drinkOnly && (!m.fetchedAt || Date.now() - Date.parse(m.fetchedAt) > DETAIL_DAYS * DAY))
      .sort((a, b) => (a.fetchedAt ? Date.parse(a.fetchedAt) : 0) - (b.fetchedAt ? Date.parse(b.fetchedAt) : 0));
    st.queue = queue.length;
    log(`Tổng ${Object.keys(db.merchants).length} quán, cần đọc chi tiết ${queue.length}`);
    let blockedInRow = 0;
    for (let i = 0; i < queue.length && !st.stop;) {
      const m = queue[i], pt = POINTS[m.pointIdx ?? 0] || POINTS[0];
      let status = 0, body = null;
      try {
        const r = await fetch(`https://portal.grab.com/foodweb/guest/v2/merchants/${m.id}?latlng=${pt.lat},${pt.lng}`, { credentials: 'include', headers: { 'x-country-code': 'VN', 'x-gfc-country': 'VN', 'accept-language': 'vi' } });
        status = r.status; body = r.ok ? await r.json() : null;
      } catch { status = 0; }
      if (status === 429 || status === 0 || status === 403) {
        blockedInRow++; st.blocked++;
        if (blockedInRow >= 40) { log('Bị chặn quá lâu, dừng.'); break; }
        await sleep(45000); continue;
      }
      blockedInRow = 0;
      const mc = body?.merchant;
      if (mc) {
        const oh = mc.openingHours || {}, dishes = [];
        for (const cat of mc.menu?.categories || []) {
          if (SKIP_CAT.test(cat.name || '')) continue;
          for (const it of cat.items || []) {
            const n = clean(it.name).slice(0, 60).trim(), p = it.priceInMinorUnit || 0;
            if (!it.available || p < 20000 || DRINK_ITEM.test(n) || dishes.some(x => x.n === n)) continue;
            dishes.push({ n, p });
          }
        }
        Object.assign(m, {
          name: clean(mc.name || m.name), cuisine: clean(mc.cuisine || '').replace(/,(?=\S)/g, ', '),
          rating: mc.rating ? Math.round(mc.rating * 10) / 10 : null, votes: mc.voteCount ?? null,
          address: clean(mc.address?.combined_address || ''), ward: wardOf(mc.address?.street || mc.address?.combined_address),
          week: Object.fromEntries(DAYS.map(d => [d, conv(oh[d])])), dishes: dishes.slice(0, 25), fetchedAt: new Date().toISOString(),
        });
      } else { m.fetchedAt = new Date().toISOString(); m.missing = (m.missing || 0) + 1; }
      i++; st.done++;
      if (st.done % 20 === 0) await save(db);
      await sleep(DELAY);
    }
    await save(db);
    st.phase = st.stop ? 'stopped' : 'finished';
    log(`Xong: đọc ${st.done} quán.`);
  })();
  return 'started';
})();

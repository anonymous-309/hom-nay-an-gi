#!/usr/bin/env python3
"""Nhập một trang danh sách quán GrabFood đã lưu (.mhtml hoặc .html) thành một danh sách cho vòng quay.

Cách lưu trang: mở food.grab.com, nhập địa chỉ, kéo xuống hết danh sách, Ctrl+S (Webpage, Single File = .mhtml).

Dùng:  python3 tools/import_grab_page.py <file.mhtml> <slug> "<Tên danh sách>"
Ví dụ: python3 tools/import_grab_page.py ~/Downloads/grab.mhtml chanh-hung "Chánh Hưng"

Kết quả: docs/data/lists/<slug>.json và cập nhật docs/data/lists.json
"""
import email, html as H, json, re, sys, unicodedata
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Grab hay ghi loại món bằng tiếng Anh: đổi sang tiếng Việt
EN_VI = {
    'milk tea': 'Trà Sữa', 'tea': 'Trà', 'snack': 'Ăn Vặt', 'broken rice': 'Cơm Tấm', 'juice': 'Nước Ép', 'rice': 'Cơm',
    'coffee': 'Cà Phê', 'hu tieu': 'Hủ Tiếu', 'chicken rice': 'Cơm Gà', 'banh mi': 'Bánh Mì', 'smoothie': 'Sinh Tố',
    'hotpot & grill': 'Lẩu & Nướng', 'noodles': 'Mì', 'noodle': 'Mì', 'scorched rice': 'Cơm Cháy',
    'vietnamese grilled pork with vermicelli': 'Bún Thịt Nướng', 'grilled pork with rice vermicelli': 'Bún Thịt Nướng',
    'japanese': 'Món Nhật', 'bun dau': 'Bún Đậu', 'vietnamese spring roll': 'Gỏi Cuốn', 'seafood dish': 'Hải Sản',
    'seafood': 'Hải Sản', 'cake': 'Bánh Ngọt', 'noodles & congee': 'Bún - Phở - Cháo', 'pho': 'Phở', 'beef pho': 'Phở Bò',
    'grilled chicken': 'Gà Nướng', 'fruit': 'Trái Cây', 'yoghurt': 'Sữa Chua', 'mixed noodles': 'Mì Trộn',
    'rice paper': 'Bánh Tráng', 'rice noodles with tofu and fermented shrimp paste': 'Bún Đậu Mắm Tôm',
    'coffee - tea - juice': 'Cà Phê - Trà - Nước Ép', 'thai fruit cocktail dessert': 'Chè Thái', 'fried rice': 'Cơm Chiên',
    'korean': 'Món Hàn', 'fried chicken': 'Gà Rán', 'hot pot': 'Lẩu', 'fried noodle': 'Mì Xào', 'fried fishball': 'Cá Viên Chiên',
    'bun rieu': 'Bún Riêu', 'central vietnamese': 'Món Miền Trung', 'dessert': 'Tráng Miệng', 'banh canh': 'Bánh Canh',
    'squid': 'Mực', 'mi quang': 'Mì Quảng', 'indian': 'Món Ấn', 'vietnamese cakes': 'Bánh Việt', 'sushi': 'Sushi',
    'southern vietnamese': 'Món Miền Nam', 'healthy food': 'Healthy', 'vietnamese beef stew': 'Bò Kho',
    'beef noodle soup': 'Bún Bò', 'dim sum': 'Dimsum', 'chicken': 'Món Gà', 'congee': 'Cháo', 'crepe': 'Bánh Crepe',
    'mille crepes': 'Bánh Crepe', 'vietnamese savory pancake': 'Bánh Xèo', 'steamed rice rolls': 'Bánh Cuốn',
    'intestines': 'Lòng', 'vietnamese pork sausage': 'Nem Nướng', 'fried spring roll': 'Chả Giò', 'matcha': 'Matcha',
    'iced coffee': 'Cà Phê', 'singaporean': 'Món Singapore', 'bbq': 'Nướng', 'skewer': 'Xiên Nướng', 'sweet soup': 'Chè',
    'duck dish': 'Món Vịt', 'veggie': 'Món Chay', 'western': 'Món Âu', 'hainanese chicken rice': 'Cơm Gà Hải Nam',
    'sticky rice': 'Xôi', 'sashimi': 'Sashimi', 'pizza': 'Pizza', 'fast food': 'Thức Ăn Nhanh', 'beef dish': 'Món Bò',
    'chinese': 'Món Hoa', 'others': 'Khác', 'black bean noodles': 'Mì Tương Đen', 'apple snails': 'Ốc', 'soup': 'Súp',
    'beverage': 'Đồ Uống', 'ice cream': 'Kem', 'bread': 'Bánh Mì', 'chicken dish': 'Món Gà', 'burger': 'Burger',
    'vegetarian': 'Món Chay', 'thai': 'Món Thái', 'western food': 'Món Âu', 'bakery': 'Bánh Ngọt',
}
# Nhóm quán: 'an' (món ăn), 'uong' (đồ uống), 'trangmieng' (tráng miệng)
DRINK_TAG, DESSERT_TAG = 'Đồ uống', 'Tráng miệng'


def nfc(s): return unicodedata.normalize('NFC', s)


def read_html(path):
    raw = Path(path).read_bytes()
    if path.lower().endswith(('.mhtml', '.mht')):
        msg = email.message_from_bytes(raw)
        for part in msg.walk():
            if part.get_content_type() == 'text/html':
                return part.get_payload(decode=True).decode(part.get_content_charset() or 'utf-8', 'replace')
        raise SystemExit('Không thấy phần HTML trong file .mhtml')
    return raw.decode('utf-8', 'replace')


def parse_cards(page):
    cards = {}
    for m in re.finditer(r'<a[^>]+href="([^"]*/restaurant/[^"]*)"[^>]*>(.*?)</a>', page, re.S):
        url = H.unescape(m.group(1)).split('?')[0]
        if url.startswith('/'): url = 'https://food.grab.com' + url
        url = url.replace('/vn/en/', '/vn/vi/')
        rid = url.rstrip('/').split('/')[-1]
        txt = [nfc(H.unescape(t)).replace('\xa0', ' ').strip() for t in re.split(r'<[^>]+>', m.group(2))]
        txt = [t for t in txt if t and t != 'Promo']
        if txt and len(txt) > len(cards.get(rid, ('', []))[1]): cards[rid] = (url, txt)
    out = []
    for rid, (url, t) in cards.items():
        r = {'id': rid, 'n': t[0], 'u': url, 'c': '', 'r': None, 'km': None}
        for s in t[1:]:
            if re.fullmatch(r'\d(\.\d)?', s): r['r'] = float(s)
            elif re.search(r'\bkm\b|phút|mins?\b', s):
                k = re.search(r'([\d.,]+)\s*km', s)
                if k: r['km'] = float(k.group(1).replace(',', '.'))
            else:
                tags = [EN_VI.get(x.strip().lower(), x.strip()) for x in s.split(',') if x.strip()]
                r['c'] = ', '.join(dict.fromkeys(tags))
        out.append(r)
    return out


def cards_from_json(path):
    """Danh sách quán dạng JSON: mỗi dòng [id, slug, tên, loại món, điểm, km] (lấy từ trang Grab trong trình duyệt)."""
    from urllib.parse import quote
    out = []
    for rid, slug, name, cuisine, rating, km in json.loads(Path(path).read_text()):
        tags = [EN_VI.get(x.strip().lower(), x.strip()) for x in (cuisine or '').split(',') if x.strip()]
        out.append({'id': rid, 'n': nfc(name), 'u': f'https://food.grab.com/vn/vi/restaurant/{quote(slug)}-delivery/{rid}',
                    'c': ', '.join(dict.fromkeys(tags)), 'r': rating, 'km': km})
    return out


GENERIC = {'Cơm', 'Bún - miến', 'Mì', 'Món bò', 'Món gà', 'Món heo'}


def classifier():
    """Chấm điểm từng nhóm món: tên quán + nhãn Grab theo thứ tự (nhãn 1 nặng nhất)."""
    cfg = json.loads((ROOT / 'categories.json').read_text())
    cats = [(c['name'], [nfc(k.lower()) for k in c['keywords']]) for c in cfg['categories']]
    order = {name: i for i, (name, _) in enumerate(cats)}
    not_snack = set(cfg.get('khongPhaiAnVat', []))
    w = cfg.get('trongSo', {})
    w_name, w_labels = w.get('tenQuan', 3), w.get('nhanGrab', [3, 2, 1])

    def match(text):
        t = ' ' + nfc(text.lower()) + ' '
        hit = [name for name, kws in cats if any(k in t for k in kws)]
        spec = [h for h in hit if h not in GENERIC]
        return spec if spec else hit  # có nhóm cụ thể thì bỏ nhóm chung chung trong cùng một chuỗi

    def tags_for(name, labels):
        score, in_name = {}, set(match(name))
        in_first = set(match(labels[0])) if labels else set()
        for h in in_name: score[h] = score.get(h, 0) + w_name
        for i, lab in enumerate(labels):
            wt = w_labels[i] if i < len(w_labels) else 1
            for h in match(lab): score[h] = score.get(h, 0) + wt
        if not_snack & set(score): score.pop('Ăn vặt', None)
        # Tên quán và nhãn Grab số 1 cùng chỉ một nhóm => quán chuyên món đó.
        # Bỏ các nhóm chỉ xuất hiện ở nhãn phụ (nhãn 2, 3…), vì quán hay khai thêm nhãn cho dễ được tìm thấy.
        if in_name & in_first - GENERIC:
            score = {h: v for h, v in score.items() if h in in_name or h in in_first}
        # xếp hạng: nhóm cụ thể trước nhóm chung (Cơm, Mì, Món bò…), rồi điểm cao, rồi có trong tên quán
        key = lambda h: (h in GENERIC, -score[h], h not in in_name, order[h])
        ranked = sorted(score, key=key)
        spec = [h for h in ranked if h not in GENERIC][:4]
        gen = [h for h in ranked if h in GENERIC][:1]
        tags = spec + gen
        return tags, (tags[0] if tags else '')
    return tags_for


def main():
    if len(sys.argv) < 4: raise SystemExit(__doc__)
    path, slug, name = sys.argv[1], sys.argv[2], sys.argv[3]
    cards = cards_from_json(path) if path.lower().endswith('.json') else parse_cards(read_html(path))
    tags_for = classifier()
    keep, kinds = [], {'an': 0, 'uong': 0, 'trangmieng': 0}
    for r in cards:
        t, top = tags_for(r['n'], [x.strip() for x in r['c'].split(',') if x.strip()])
        # nhóm quán theo nhóm món điểm cao nhất (nhãn Grab số 1 + tên quán quyết định chính)
        r['k'] = 'uong' if top == DRINK_TAG else ('trangmieng' if top == DESSERT_TAG else 'an')
        r['t'] = t
        if top: r['p'] = top
        kinds[r['k']] += 1
        keep.append({k: v for k, v in r.items() if v not in (None, '', [])})
    keep.sort(key=lambda r: r.get('km') or 99)
    out_dir = ROOT / 'docs' / 'data' / 'lists'
    out_dir.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).isoformat(timespec='seconds')
    (out_dir / f'{slug}.json').write_text(json.dumps({'name': name, 'updated': now, 'restaurants': keep}, ensure_ascii=False, separators=(',', ':')))
    idx_path = ROOT / 'docs' / 'data' / 'lists.json'
    idx = json.loads(idx_path.read_text()) if idx_path.exists() else {'lists': []}
    idx['lists'] = [l for l in idx['lists'] if l['slug'] != slug] + [{'slug': slug, 'name': name, 'count': len(keep), 'updated': now}]
    idx_path.write_text(json.dumps(idx, ensure_ascii=False, indent=1))
    print(f'"{name}": {len(keep)} quán — món ăn {kinds["an"]}, đồ uống {kinds["uong"]}, tráng miệng {kinds["trangmieng"]}')


if __name__ == '__main__':
    main()

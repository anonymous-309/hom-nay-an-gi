# Hôm nay ăn gì?

Nghĩ mãi không biết ăn gì thì để vòng quay chọn quán và món giúp bạn. Dữ liệu lấy từ GrabFood khu Quận 1, 2, 3, 4, 5, 8, 10 (TP.HCM).

Trang web: https://anonymous-309.github.io/hom-nay-an-gi/

## Bên trong có gì

| File | Dùng để |
|---|---|
| `docs/index.html` | Trang vòng quay: lọc theo khu vực, phường, loại món, điểm, số đánh giá, giờ mở cửa |
| `docs/manual.json` | **Admin chỉnh tay**, không bao giờ bị máy ghi đè |
| `categories.json` | **Admin chỉnh** từ khoá phân loại món (Cơm tấm, Bún chả, Món bò…) |
| `config.json` | Các điểm cào theo khu vực, tốc độ |
| `tools/browser-crawl.js` | Script cào chạy trong trình duyệt |
| `build.mjs` | Phân loại món + xuất dữ liệu gọn cho trang |
| `data/merchants.json` | Dữ liệu thô đã cào (máy tự cập nhật, đừng sửa tay) |
| `docs/data/` | Dữ liệu cho trang (máy tự tạo, đừng sửa tay) |

## Cập nhật dữ liệu thế nào

Grab chặn máy chủ nước ngoài (GitHub Actions bị trả 403), nên việc cào chạy **trong trình duyệt trên máy có IP Việt Nam**:

1. Mở `https://food.grab.com/vn/vi/` trong trình duyệt.
2. Chạy `tools/browser-crawl.js` trong tab đó (Claude làm hộ, hoặc dán vào Console), kèm `window.__CRAWL_CONFIG` = nội dung `config.json`.
3. Script đọc danh sách quán ở từng điểm, rồi đọc chi tiết từng quán (điểm, số đánh giá, phường, giờ mở cửa từng ngày, menu), cách nhau 4 giây để không bị chặn. Tiến độ lưu trong trình duyệt (IndexedDB), tắt tab vẫn chạy tiếp được lần sau.
4. `window.__crawlExport()` tải về `merchants.json` → chép vào `data/merchants.json` → chạy `node build.mjs` → commit + push. Trang tự cập nhật.

## Admin chỉnh tay: `docs/manual.json`

Sửa ngay trên GitHub (bấm biểu tượng bút chì), Commit xong khoảng 1 phút là trang cập nhật.

```json
{
  "hide": ["5-C4AGVBAUJU3EBE"],
  "restaurants": [
    {
      "id": "bun-bo-co-ba",
      "name": "Bún bò Cô Ba",
      "cuisine": "Bún bò",
      "area": "Quận 2",
      "ward": "Thủ Thiêm",
      "rating": 4.7,
      "votes": 120,
      "tags": ["Bún bò Huế"],
      "hours": "06:00-10:00 16:00-21:00",
      "url": "https://food.grab.com/vn/vi/restaurant/...",
      "dishes": [
        { "n": "Bún bò đặc biệt", "p": 65000, "cat": "Bún bò Huế" },
        { "n": "Bún bò giò heo", "p": 55000, "cat": "Bún bò Huế" }
      ]
    }
  ]
}
```

- `hide`: id các quán muốn ẩn (id là đoạn cuối link Grab, ví dụ `5-C363RRNXTK4KRJ`).
- `restaurants`: thêm quán mới, hoặc dùng đúng id của quán Grab để **sửa** vài trường (chỉ ghi trường muốn sửa, ví dụ đổi `tags` hay `hours`).
- Giờ khác nhau theo ngày thì dùng `"week": {"mon": "10:00-21:00", "tue": "", ...}` thay cho `hours` (chuỗi rỗng là nghỉ).

## Admin chỉnh phân loại món: `categories.json`

Mỗi nhóm có danh sách từ khoá. Món khớp nhóm nào **đứng trước** thì thuộc nhóm đó, nên nhóm cụ thể (Bún bò Huế) để trên, nhóm chung (Món bò, Cơm, Bún) để dưới. Sửa xong, lần chạy workflow kế tiếp sẽ phân loại lại toàn bộ (hoặc bấm chạy tay).

## Thêm khu vực

Thêm điểm vào `points` trong `config.json`: `{ "area": "Quận 7", "name": "Phú Mỹ Hưng", "lat": 10.729, "lng": 106.721 }`. Grab chỉ trả về quán quanh mỗi điểm khoảng vài km, nên các điểm nên cách nhau ~1,5–2 km.

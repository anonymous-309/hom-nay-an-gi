# Hôm nay ăn gì?

Nghĩ mãi không biết ăn gì thì để vòng quay chọn quán (và món, nếu có menu) giúp bạn. Dữ liệu là các danh sách quán GrabFood theo từng địa chỉ.

Trang web: https://anonymous-309.github.io/hom-nay-an-gi/

## Thêm một danh sách quán mới

Grab chặn máy chủ nước ngoài và giới hạn tốc độ gọi, nên mình **không cào tự động**. Thay vào đó:

1. Mở https://food.grab.com/vn/vi/ trên máy tính, nhập địa chỉ muốn lấy.
2. Kéo xuống cuối danh sách quán cho tới khi không tải thêm (Grab hiện tối đa khoảng 250 quán gần nhất).
3. Bấm **Ctrl+S**, chọn kiểu **Webpage, Single File (.mhtml)**, lưu lại.
4. Chạy (file .mhtml, hoặc file .json dạng `[[id, slug, tên, loại món, điểm, km], ...]` lấy từ trang Grab, xem `tools/raw/`):
   ```
   python3 tools/import_grab_page.py <file.mhtml> <ten-ngan> "<Tên danh sách>"
   ```
   Ví dụ: `python3 tools/import_grab_page.py grab.mhtml chanh-hung "Chánh Hưng"`
5. Commit + push. Danh sách mới hiện trong ô **Danh sách quán** trên trang.

Script sẽ: đổi loại món tiếng Anh sang tiếng Việt, gắn nhãn món theo `categories.json`, và chia quán thành 3 nhóm **Món ăn / Đồ uống / Tráng miệng** (quán có món ăn thì vào nhóm Món ăn; quán chỉ có nước hoặc chè, kem, bánh ngọt thì vào Đồ uống hoặc Tráng miệng).

Trang danh sách của Grab chỉ có tên, loại món, điểm, khoảng cách. **Giờ mở cửa, số đánh giá, menu, phường** thì không có, nên quán nhập theo cách này coi như "chưa rõ giờ", và vòng quay chỉ chọn quán (món xem trên Grab). Muốn bổ sung cho quán nào thì dùng `docs/manual.json`.

## Các file

| File | Dùng để |
|---|---|
| `docs/index.html` | Trang vòng quay, 3 chế độ: **quay chọn quán**, **quay chọn món** (rồi gợi ý quán bán món đó), **quay ý tưởng** (gợi ý một món cụ thể, lọc món Việt / quốc tế và từng loại) |
| `docs/data/ideas.json` | **Admin chỉnh** danh sách ~140 ý tưởng món cho chế độ Quay ý tưởng |
| `docs/data/lists.json`, `docs/data/lists/*.json` | Các danh sách quán (do script tạo) |
| `docs/manual.json` | **Admin chỉnh tay**, không bị script ghi đè |
| `categories.json` | **Admin chỉnh** từ khoá phân loại món |
| `tools/import_grab_page.py` | Đọc trang Grab đã lưu thành danh sách |

## Admin chỉnh tay: `docs/manual.json`

Sửa ngay trên GitHub (bấm bút chì), Commit xong khoảng 1 phút là trang cập nhật.

```json
{
  "hide": ["5-C4AGVBAUJU3EBE"],
  "restaurants": [
    {
      "id": "5-C6X2J7NCDANWNN",
      "name": "Cơm tấm Thức - 447A Lê Văn Lương",
      "hours": "06:00-14:00 16:00-21:30",
      "dishes": [
        { "n": "Cơm tấm sườn bì chả", "p": 55000, "cat": "Cơm tấm" }
      ]
    },
    {
      "id": "quan-nha-minh",
      "list": "chanh-hung",
      "name": "Bún bò Cô Ba",
      "cuisine": "Bún bò",
      "km": 0.5,
      "tags": ["Bún bò Huế"],
      "url": "https://food.grab.com/vn/vi/restaurant/..."
    }
  ]
}
```

- `hide`: id các quán muốn ẩn (id là đoạn cuối link Grab).
- `restaurants`: dùng đúng id của quán Grab để **bổ sung/sửa** (giờ, món, nhãn…), hoặc id mới để **thêm quán**. `list` (không bắt buộc) chỉ định danh sách; bỏ trống thì áp cho mọi danh sách.
- Giờ khác nhau theo ngày: `"week": {"mon": "10:00-21:00", "tue": "", ...}` thay cho `hours` (chuỗi rỗng là nghỉ).

## Ý tưởng món: `docs/data/ideas.json`

Dùng cho chế độ **Quay ý tưởng** (gọi đồ về nhà). Mặc định trang **tự chọn theo giờ**: sáng (5–10h), trưa (10–14h), tối (17–22h), khuya (22–5h) thì gợi ý **đồ ăn** hợp bữa; giờ xế (14–17h) thì gợi ý **ăn xế, ăn vặt**. Chế độ quay quán cũng có lựa chọn "Theo giờ" như vậy.

Mỗi món: `n` tên, `mega` (`an` đồ ăn, `xe` ăn xế/ăn vặt/chè, `uong` đồ uống), `vung` (`vn` / `qt`, cho đồ ăn), `loai` (món Việt: Cơm - xôi, Phở, Bún, Miến, Mì - hủ tiếu, Bánh canh, Cháo, Bánh mì, Bánh cuốn - bánh xèo, Lẩu - nướng - hải sản, Món nhậu - gỏi, Đồ Hoa, Chay; quốc tế: Nhật, Hàn, Thái, Ý, Âu - Mỹ, Ấn, Mexico, Singapore - Malaysia - Indo, Trung Đông, Healthy; ăn xế: Ăn vặt, Chè - tráng miệng), `bua` (khung giờ hợp: s, t, c, k), `xe: true` (món ăn cũng hợp làm ăn xế), `nhom` (nhóm trong `categories.json` để gợi ý quán), `kw` (từ khoá tìm trong tên quán), `bo` (từ khoá loại trừ). Thêm món thì thêm một dòng, hoặc thêm vào `"ideas": [...]` trong `docs/manual.json`.

## Phân loại món: `categories.json`

Mỗi nhóm có danh sách từ khoá, xét từ trên xuống. Nhóm cụ thể (Bún bò Huế) để trên, nhóm chung (Món bò, Cơm, Bún) để dưới. Cách chấm điểm (`trongSo`): mỗi nhóm món khớp trong **tên quán** được 3 điểm, khớp **nhãn Grab thứ 1 / 2 / 3** được 3 / 2 / 1 điểm. Nhóm cụ thể (Cơm tấm, Bò kho…) luôn xếp trên nhóm chung (Cơm, Món bò…); nhóm đứng đầu là nhóm chính của quán, và quyết định quán thuộc Món ăn, Đồ uống hay Tráng miệng. Nếu **tên quán và nhãn Grab số 1 cùng chỉ một nhóm** (ví dụ "Hủ Tiếu Hoa" + nhãn 1 "Hủ Tiếu") thì quán được coi là chuyên món đó: các nhóm chỉ có ở nhãn phụ (nhãn 2 "Bò Kho") bị bỏ, vì quán hay khai thêm nhãn cho dễ được tìm thấy.

Danh sách `khongPhaiAnVat`: quán có món thuộc các nhóm này sẽ không bị gắn nhãn **Ăn vặt** (kể cả khi Grab ghi là ăn vặt), ví dụ `"Bò kho"`. Sửa xong chạy lại script nhập cho các danh sách để gắn nhãn lại.

# AURORA-FX AI

Nguyên mẫu nghiên cứu cho phân loại chế độ thị trường XAUUSD lịch sử, phân tích
biến động và phát hiện bất thường. Đây không phải hệ thống giao dịch, không tạo
tín hiệu giao dịch trực tiếp và không thực hiện giao dịch.

**Mọi kết quả chỉ phục vụ nghiên cứu học thuật trên dữ liệu lịch sử, không phải khuyến nghị đầu tư hay tín hiệu giao dịch.**

## Kiến trúc
- `frontend/`: bảng điều khiển React + TypeScript + Vite
- `backend/`: API Cloudflare Worker + binding D1
- `database/`: schema D1 và metadata seed
- `ai-engine/`: pipeline nghiên cứu Python (pandas, scikit-learn)

## Điều kiện
- Node.js 20+
- Python 3.10+
- Tài khoản Cloudflare để triển khai (không bắt buộc khi phát triển local)

## 1. Frontend
```bash
cd frontend
npm install
npm run dev
```

## 2. Chạy Worker API local
```bash
cd backend
npm install
npx wrangler dev
```
Worker chạy tại `http://localhost:8787`. Với D1 local, Wrangler chỉ sử dụng
placeholder `preview_database_id` sau khi bạn tạo database local hoặc cập nhật cấu hình.
Bạn có thể kiểm tra `/api/health` trước khi cần D1.

## 3. Khởi tạo D1
Tạo database D1:
```bash
cd backend
npx wrangler d1 create aurora_fx_db
```
Sao chép `database_id` trả về vào `backend/wrangler.jsonc`, thay thế
`REPLACE_WITH_D1_DATABASE_ID`. Sau đó áp dụng schema:
```bash
npx wrangler d1 execute aurora_fx_db --remote --file ../database/schema.sql
```

## 4. Triển khai
Từ `backend/`:
```bash
npm install
npx wrangler deploy
```
Worker phục vụ bản build Vite từ `frontend/dist` qua binding `assets`.
Luôn build frontend trước khi triển khai:
```bash
cd frontend
npm run build
cd ../backend
npx wrangler deploy
```

## 5. AI Engine nghiên cứu
```bash
cd ai-engine
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
source .venv/bin/activate
pip install -r requirements.txt
python run_research.py --input data/sample_xauusd.csv --output outputs
```
Dữ liệu sample đi kèm là dữ liệu tổng hợp, chỉ dùng để kiểm thử pipeline. Trước khi
nghiên cứu, hãy thay bằng dữ liệu lịch sử có giấy phép phù hợp.

## Định dạng CSV
Cột bắt buộc: `timestamp, open, high, low, close`
Cột tùy chọn: `volume`. Timestamp nên theo ISO-8601 hoặc pandas có thể phân tích.

## Biện pháp bảo vệ nghiên cứu
Chỉ dùng dữ liệu lịch sử/offline. Đánh giá mô hình bằng chia tập theo thời gian để
giảm rò rỉ look-ahead. Báo cáo độ không chắc chắn và giới hạn; không diễn giải
đầu ra mô hình như khuyến nghị đầu tư.

## CI/CD
GitHub Actions chạy frontend build, backend type-check, Python compile, dependency
audit và secret scan. PR dùng Worker dry-run; push `main` build frontend rồi deploy
Worker bằng GitHub secret `CLOUDFLARE_API_TOKEN`. Không lưu token trong repository.

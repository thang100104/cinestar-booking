# Hướng dẫn làm việc

- Đọc README.md và docs/PROJECT_STATUS.md trước khi thay đổi nghiệp vụ.
- Dùng MySQL thật; không thay DB bằng dữ liệu cố định trong giao diện.
- Mọi giá tiền tính ở server, đơn vị số nguyên VNĐ.
- Giữ ghế, thanh toán, check-in và khuyến mãi phải đi qua transaction.
- Bảo vệ API bằng kiểm tra quyền và chủ sở hữu; không ghi bí mật vào log.
- Chạy npm run lint, npm run typecheck, npm test, npm run test:e2e và npm run build khi thay đổi nghiệp vụ.
- Cập nhật trạng thái kiểm thử trung thực trong docs/PROJECT_STATUS.md.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

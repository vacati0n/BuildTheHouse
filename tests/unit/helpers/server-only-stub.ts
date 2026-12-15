/**
 * vitest chạy ngoài Next.js nên gói "server-only" tự ném lỗi khi được import.
 * Thay nó bằng module rỗng chỉ trong test. Ràng buộc thật vẫn còn: Next.js
 * kiểm lúc build, và `npm run build` sẽ hỏng nếu một Client Component lỡ
 * import nhầm module máy chủ.
 */
export {};

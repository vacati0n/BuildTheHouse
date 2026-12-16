import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Địa chỉ máy chủ Next.js, nhìn từ phía điện thoại.
 *
 * Đây là cái bẫy đầu tiên và tốn thời gian nhất khi đưa app lên điện thoại:
 * `localhost` trên điện thoại là **chính cái điện thoại**, không phải máy đang
 * chạy `npm run dev`. Ghi cứng `http://localhost:3000` thì máy ảo iOS chạy
 * được (nó dùng chung mạng với máy Mac), còn điện thoại thật thì không — và
 * lỗi hiện ra chỉ là "Network request failed", chẳng chỉ vào đâu cả.
 *
 * Cách thoát: lúc chạy `expo start`, Metro đã biết IP của máy lập trình trong
 * mạng LAN — nó phải biết, vì chính điện thoại vừa tải gói JavaScript từ đó
 * về. `Constants.expoConfig.hostUri` giữ địa chỉ ấy, ví dụ
 * `192.168.1.12:8081`. Lấy phần IP, ghép với cổng của Next.js là xong, không
 * phải sửa tay ở mỗi máy và mỗi lần đổi mạng.
 *
 * Bản cài thật (không có Metro) không có `hostUri`, nên lúc đó `extra.mayChu`
 * trong app.json là bắt buộc.
 */

/** Cổng dev của app Next.js. 3000 đang có máy chủ của cây mã chính. */
const CONG_NEXT = 3001;

function tuMetro(): string | null {
  // hostUri nằm ở hai chỗ khác nhau tuỳ phiên bản SDK và tuỳ chạy Expo Go hay
  // dev build. Thử cả hai thay vì tin vào một chỗ.
  const host =
    Constants.expoConfig?.hostUri ??
    (Constants.expoGoConfig as { debuggerHost?: string } | undefined)?.debuggerHost;
  if (!host) return null;
  const ip = host.split(":")[0];
  if (!ip) return null;
  return `http://${ip}:${CONG_NEXT}`;
}

export function mayChu(): string {
  const datTay = (Constants.expoConfig?.extra as { mayChu?: string } | undefined)?.mayChu;
  if (datTay) return datTay.replace(/\/$/, "");

  // Chạy thử trên trình duyệt của chính máy lập trình: ở đây `localhost` đúng
  // nghĩa là máy lập trình, nên dùng thẳng.
  if (Platform.OS === "web") return `http://localhost:${CONG_NEXT}`;

  const doan = tuMetro();
  if (doan) return doan;

  throw new Error(
    "Không biết máy chủ ở đâu. Điền expo.extra.mayChu trong mobile/app.json.",
  );
}

/**
 * Keycloak nhìn từ phía điện thoại.
 *
 * KHÔNG lấy thẳng `issuer` mà `/api/mobile/cau-hinh` trả về. Máy chủ Next.js
 * tự nói chuyện với Keycloak qua `http://localhost:8080`, nên nó khai issuer
 * đúng như vậy — mà với điện thoại thì địa chỉ đó trỏ về chính nó. Nhận
 * nguyên chuỗi ấy là app treo ở màn hình đăng nhập mà không báo gì.
 *
 * Nên giữ lại phần đường dẫn (tên realm) và thay phần máy chủ bằng đúng cái
 * máy đang chạy Next.js — vì trên máy lập trình, Keycloak cũng nằm ở đó.
 *
 * Lên thật thì Keycloak có tên miền riêng và hàm này chỉ việc trả về nguyên
 * `issuer`; lúc đó điều kiện `localhost` bên dưới tự nhiên không khớp nữa.
 */
export function issuerChoDienThoai(issuer: string): string {
  const u = new URL(issuer);
  if (u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return issuer;

  const goc = new URL(mayChu());
  if (goc.hostname === "localhost" || goc.hostname === "127.0.0.1") return issuer;

  u.protocol = goc.protocol;
  u.hostname = goc.hostname;
  // Cổng của Keycloak giữ nguyên (8080); chỉ đổi máy.
  return u.toString().replace(/\/$/, "");
}

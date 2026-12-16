import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Chỗ cất token trên điện thoại.
 *
 * Bản web cất token trong bảng `AuthSession` của máy chủ, trình duyệt chỉ giữ
 * một cookie `httpOnly` trỏ tới đó — DECISIONS.md giải thích vì sao. Trên điện
 * thoại cách đó không còn: app tự nói chuyện với Keycloak nên token nằm trong
 * tay app, và không có cookie `httpOnly` nào để núp sau.
 *
 * `expo-secure-store` đưa token vào Keychain (iOS) và vào kho có Keystore hậu
 * thuẫn (Android). Hơn hẳn `AsyncStorage`, vì AsyncStorage chỉ là một file
 * thường: máy đã root/jailbreak, hoặc một bản sao lưu đầy đủ, là đọc được.
 *
 * `WHEN_UNLOCKED_THIS_DEVICE_ONLY` là có chủ ý: refresh token mở được sổ chi
 * của cả nhà, nên nó không nên theo bản sao lưu iCloud sang một chiếc máy
 * khác. Đổi máy thì đăng nhập lại — một lần, và đó là cái giá đúng.
 */

const KHOA = "xaynha.phien";

/** `expo-secure-store` không có trên web. Bản web chỉ để chạy thử. */
const laWeb = Platform.OS === "web";

export interface PhienLuu {
  accessToken: string;
  refreshToken: string;
  /** Mốc hết hạn của access token, tính bằng ms kể từ epoch. */
  hetHanLuc: number;
  /** Realm mà phiên này thuộc về — xem `doc()` để biết vì sao cần. */
  issuer: string;
}

export async function luu(p: PhienLuu): Promise<void> {
  const json = JSON.stringify(p);
  if (laWeb) {
    // KHÔNG AN TOÀN, và cố ý chỉ có ở web: localStorage thì mọi script trên
    // trang đều đọc được. Chấp nhận được vì bản web của app điện thoại chỉ
    // chạy trên máy lập trình. Bản web thật của dự án là app Next.js, và nó
    // không bao giờ để token ra tới trình duyệt.
    globalThis.localStorage?.setItem(KHOA, json);
    return;
  }
  await SecureStore.setItemAsync(KHOA, json, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function doc(issuerDangDung: string): Promise<PhienLuu | null> {
  const json = laWeb
    ? (globalThis.localStorage?.getItem(KHOA) ?? null)
    : await SecureStore.getItemAsync(KHOA);
  if (!json) return null;

  let p: PhienLuu;
  try {
    p = JSON.parse(json) as PhienLuu;
  } catch {
    await xoa();
    return null;
  }
  if (!p.accessToken || !p.refreshToken) {
    await xoa();
    return null;
  }

  // Token của realm cũ mà đem gửi cho realm mới thì máy chủ trả 401, và app
  // sẽ hiện "hết phiên" — một câu sai, vì phiên có hết đâu, chỉ là người dùng
  // vừa trỏ app sang máy chủ khác. Phát hiện ngay ở đây thì màn hình đăng
  // nhập hiện ra sạch sẽ thay vì một vòng thử-rồi-lỗi.
  if (p.issuer && p.issuer !== issuerDangDung) {
    await xoa();
    return null;
  }
  return p;
}

export async function xoa(): Promise<void> {
  if (laWeb) {
    globalThis.localStorage?.removeItem(KHOA);
    return;
  }
  await SecureStore.deleteItemAsync(KHOA);
}

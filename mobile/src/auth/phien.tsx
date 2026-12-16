import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { issuerChoDienThoai, mayChu } from "../cau-hinh";
import * as kho from "./kho";

/**
 * Đăng nhập Keycloak trên điện thoại.
 *
 * Khác bản web ở chỗ nào, và vì sao:
 *
 * 1. KHÔNG có cookie. Bản web giữ phiên bằng cookie `httpOnly` trỏ tới bảng
 *    `AuthSession` trên máy chủ. App điện thoại không chạy trong trình duyệt
 *    nên không có cookie nào để nhận; nó tự cầm token và đính vào header
 *    `Authorization` ở mỗi lần gọi.
 *
 * 2. Cửa sổ đăng nhập là của HỆ ĐIỀU HÀNH, không phải một WebView trong app.
 *    `expo-auth-session` mở `ASWebAuthenticationSession` (iOS) và
 *    Chrome Custom Tabs (Android). Nhét form đăng nhập vào WebView của chính
 *    app thì app đọc được mật khẩu người dùng gõ — đó đúng là thứ OAuth sinh
 *    ra để tránh, và cũng là thứ Apple từ chối khi duyệt.
 *
 * 3. Người dùng quay về qua deep link `xaynha://dang-nhap`, không phải qua
 *    một URL http. Keycloak phải được khai báo trước là chấp nhận địa chỉ ấy
 *    — xem backend/infra/keycloak/setup-mobile-client.sh.
 *
 * 4. PKCE không còn là "nên có" mà là thứ duy nhất chống đỡ. Client
 *    `xaynha-web` là public client, không có secret. Trên web, redirect_uri
 *    là một địa chỉ https mà chỉ máy chủ thật trả lời được. Trên điện thoại,
 *    `xaynha://` là một cái tên mà **ứng dụng khác cũng đăng ký trùng được** —
 *    nên authorization code có thể rơi vào tay app khác. PKCE làm cho cái
 *    code ấy vô dụng với bất kỳ ai không giữ `code_verifier`.
 *    `AuthRequest` của expo-auth-session mặc định bật PKCE S256.
 */

// Trên web, cửa sổ đăng nhập quay về chính trang này; dòng dưới đóng nốt
// luồng đang chờ. Trên native nó không làm gì, nhưng gọi vô điều kiện thì
// không phải nhớ một ngoại lệ.
WebBrowser.maybeCompleteAuthSession();

/** Làm mới sớm 30 giây, đúng bằng REFRESH_SKEW_MS của bản web (lib/oidc-session.ts). */
const SOM_MS = 30_000;

export type VaiTro = "owner" | "viewer";

interface CauHinhMayChu {
  issuer: string;
  clientId: string;
}

interface Phien {
  dangTai: boolean;
  /** Lỗi ở mức "chưa dùng app được", ví dụ không gọi nổi máy chủ. */
  loi: string | null;
  cauHinh: CauHinhMayChu | null;
  daDangNhap: boolean;
  dangBamDangNhap: boolean;
  dangNhap: () => Promise<void>;
  dangXuat: () => Promise<void>;
  /** Access token còn hạn, tự làm mới. `null` nghĩa là phải đăng nhập lại. */
  layToken: () => Promise<string | null>;
  taiLaiCauHinh: () => Promise<void>;
}

const Ctx = createContext<Phien | null>(null);

export function usePhien(): Phien {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePhien phải nằm trong <PhienProvider>");
  return c;
}

export function PhienProvider({ children }: { children: React.ReactNode }) {
  const [dangTai, setDangTai] = useState(true);
  const [loi, setLoi] = useState<string | null>(null);
  const [cauHinh, setCauHinh] = useState<CauHinhMayChu | null>(null);
  const [daDangNhap, setDaDangNhap] = useState(false);
  const [dangBamDangNhap, setDangBamDangNhap] = useState(false);

  const discovery = useRef<AuthSession.DiscoveryDocument | null>(null);
  // Một lần làm mới đang chạy. Xem `lamMoi()` bên dưới để biết vì sao phải có.
  const dangLamMoi = useRef<Promise<string | null> | null>(null);

  const redirectUri = useMemo(
    () => AuthSession.makeRedirectUri({ scheme: "xaynha", path: "dang-nhap" }),
    [],
  );

  const taiLaiCauHinh = useCallback(async () => {
    setDangTai(true);
    setLoi(null);
    try {
      const res = await fetch(`${mayChu()}/api/mobile/cau-hinh`);
      if (!res.ok) throw new Error(`Máy chủ trả ${res.status}`);
      const json = (await res.json()) as {
        keycloak: CauHinhMayChu | null;
        dangNhapKeycloak: boolean;
      };
      if (!json.dangNhapKeycloak || !json.keycloak) {
        throw new Error(
          "Máy chủ đang chạy chế độ mật khẩu. Điền KEYCLOAK_ISSUER trong .env rồi chạy lại.",
        );
      }
      const issuer = issuerChoDienThoai(json.keycloak.issuer);
      const cfg = { issuer, clientId: json.keycloak.clientId };
      setCauHinh(cfg);

      discovery.current = await AuthSession.fetchDiscoveryAsync(issuer);
      setDaDangNhap((await kho.doc(issuer)) !== null);
    } catch (err) {
      setLoi(err instanceof Error ? err.message : String(err));
      setCauHinh(null);
      setDaDangNhap(false);
    } finally {
      setDangTai(false);
    }
  }, []);

  useEffect(() => {
    void taiLaiCauHinh();
  }, [taiLaiCauHinh]);

  const dangNhap = useCallback(async () => {
    if (!cauHinh || !discovery.current) return;
    setDangBamDangNhap(true);
    setLoi(null);
    try {
      const req = new AuthSession.AuthRequest({
        clientId: cauHinh.clientId,
        redirectUri,
        scopes: ["openid", "profile", "email"],
        // Mặc định đã là true; viết ra để người đọc sau không phải đi tra,
        // vì bỏ nó đi là mất luôn thứ duy nhất bảo vệ client công khai này.
        usePKCE: true,
      });

      const kq = await req.promptAsync(discovery.current);
      if (kq.type !== "success") {
        // Người dùng bấm Huỷ hoặc đóng cửa sổ — không phải lỗi, đừng hiện
        // màn hình đỏ cho một hành động cố ý.
        if (kq.type === "error") {
          setLoi(kq.error?.message ?? "Keycloak từ chối đăng nhập");
        }
        return;
      }

      const code = kq.params.code;
      if (!code) {
        setLoi("Keycloak quay về nhưng không kèm mã đăng nhập");
        return;
      }

      const token = await AuthSession.exchangeCodeAsync(
        {
          clientId: cauHinh.clientId,
          code,
          redirectUri,
          // Đây là chỗ PKCE khép lại: gửi kèm verifier mà chỉ app này giữ.
          extraParams: { code_verifier: req.codeVerifier ?? "" },
        },
        discovery.current,
      );

      await kho.luu({
        accessToken: token.accessToken,
        refreshToken: token.refreshToken ?? "",
        hetHanLuc: Date.now() + (token.expiresIn ?? 300) * 1000,
        issuer: cauHinh.issuer,
      });
      setDaDangNhap(true);
    } catch (err) {
      setLoi(err instanceof Error ? err.message : String(err));
    } finally {
      setDangBamDangNhap(false);
    }
  }, [cauHinh, redirectUri]);

  const dangXuat = useCallback(async () => {
    await kho.xoa();
    setDaDangNhap(false);
    // Cố ý KHÔNG mở trang đăng xuất của Keycloak. Phiên trình duyệt của hệ
    // điều hành vẫn còn, nên lần đăng nhập sau không phải gõ mật khẩu lại —
    // đúng ý khi chỉ muốn đổi tài khoản thì hiếm mà mở app thì hằng ngày.
    // Muốn thoát hẳn cả Keycloak thì mở `end_session_endpoint` ở đây.
  }, []);

  /**
   * Đổi refresh token lấy access token mới.
   *
   * Gộp các lần trùng nhau bằng một `Promise` đang chạy — y hệt `dangLamMoi`
   * trong lib/oidc-session.ts của bản web, và vì đúng một lý do. Realm bật
   * `revokeRefreshToken` với `maxReuse: 0`: refresh token chết ngay khi dùng.
   * Màn hình Tổng quan gọi nhiều API một lúc, nên nếu hai lần gọi cùng thấy
   * token hết hạn thì cả hai đem CÙNG một refresh token đi đổi, lần thứ hai
   * bị Keycloak từ chối, và người dùng bị đá ra giữa chừng. DECISIONS.md gọi
   * đây là lỗi chập chờn khó lần nhất của dự án; nó không tự biến mất khi
   * đổi sang React Native.
   */
  const lamMoi = useCallback(
    async (p: kho.PhienLuu): Promise<string | null> => {
      if (dangLamMoi.current) return dangLamMoi.current;

      const viec = (async (): Promise<string | null> => {
        if (!cauHinh || !discovery.current) return null;
        try {
          const moi = await AuthSession.refreshAsync(
            { clientId: cauHinh.clientId, refreshToken: p.refreshToken },
            discovery.current,
          );
          await kho.luu({
            accessToken: moi.accessToken,
            // Token cũ đã chết ngay lúc dùng. Không ghi đè cái mới là lần sau
            // không còn đường làm mới nữa.
            refreshToken: moi.refreshToken ?? p.refreshToken,
            hetHanLuc: Date.now() + (moi.expiresIn ?? 300) * 1000,
            issuer: p.issuer,
          });
          return moi.accessToken;
        } catch (err) {
          console.warn("[phien] làm mới token hỏng, xoá phiên:", err);
          await kho.xoa();
          setDaDangNhap(false);
          return null;
        }
      })();

      dangLamMoi.current = viec;
      try {
        return await viec;
      } finally {
        dangLamMoi.current = null;
      }
    },
    [cauHinh],
  );

  const layToken = useCallback(async (): Promise<string | null> => {
    if (!cauHinh) return null;
    const p = await kho.doc(cauHinh.issuer);
    if (!p) {
      setDaDangNhap(false);
      return null;
    }
    if (p.hetHanLuc - Date.now() > SOM_MS) return p.accessToken;
    return lamMoi(p);
  }, [cauHinh, lamMoi]);

  const gia = useMemo<Phien>(
    () => ({
      dangTai,
      loi,
      cauHinh,
      daDangNhap,
      dangBamDangNhap,
      dangNhap,
      dangXuat,
      layToken,
      taiLaiCauHinh,
    }),
    [dangTai, loi, cauHinh, daDangNhap, dangBamDangNhap, dangNhap, dangXuat, layToken, taiLaiCauHinh],
  );

  return <Ctx.Provider value={gia}>{children}</Ctx.Provider>;
}

import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePhien } from "../src/auth/phien";
import { useMau } from "../src/ui/mau";

/**
 * Màn hình đăng nhập.
 *
 * Một nút duy nhất, giống hệt trang `/login` của bản web khi bật Keycloak:
 * app không bao giờ dựng ô nhập mật khẩu. Mật khẩu chỉ được gõ vào trang của
 * Keycloak, trong cửa sổ của hệ điều hành — app không thấy, không giữ, không
 * làm rơi được.
 *
 * Đường dẫn `/dang-nhap` trùng với `path` của deep link `xaynha://dang-nhap`
 * là cố ý: người dùng quay về đúng màn hình đã bấm đi, nên lỡ có trục trặc
 * thì họ thấy nút Đăng nhập chứ không thấy một trang trắng.
 */
export default function ManDangNhap() {
  const m = useMau();
  const inset = useSafeAreaInsets();
  const { dangTai, loi, cauHinh, dangBamDangNhap, dangNhap, taiLaiCauHinh } = usePhien();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: m.bg }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        padding: 24,
        paddingTop: inset.top + 24,
        paddingBottom: inset.bottom + 24,
      }}
    >
      <Text style={{ fontSize: 24, fontWeight: "700", color: m.ink }}>Sổ chi phí xây nhà</Text>
      <Text style={{ marginTop: 6, fontSize: 15, color: m.muted }}>
        Đăng nhập bằng tài khoản Keycloak của nhà.
      </Text>

      {dangTai ? (
        <View style={{ marginTop: 28, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <ActivityIndicator color={m.accent} />
          <Text style={{ color: m.muted }}>Đang hỏi máy chủ…</Text>
        </View>
      ) : null}

      {loi ? (
        <View
          // Không chỉ dựa vào màu để báo lỗi: có chữ "Không vào được" đi kèm,
          // đúng nguyên tắc tiếp cận mà bản web đang giữ.
          accessibilityRole="alert"
          style={{
            marginTop: 20,
            padding: 14,
            borderRadius: 10,
            backgroundColor: m.dangerSoft,
            borderWidth: 1,
            borderColor: m.danger,
          }}
        >
          <Text style={{ fontWeight: "700", color: m.danger }}>Không vào được</Text>
          <Text style={{ marginTop: 4, color: m.ink2, lineHeight: 20 }}>{loi}</Text>
          <Text style={{ marginTop: 8, fontSize: 13, color: m.muted, lineHeight: 19 }}>
            Kiểm tra: máy chủ Next.js đã chạy chưa, điện thoại có cùng mạng Wi‑Fi với máy không,
            và `expo.extra.mayChu` trong app.json có đúng địa chỉ không.
          </Text>
        </View>
      ) : null}

      {!dangTai ? (
        <Pressable
          accessibilityRole="button"
          disabled={!cauHinh || dangBamDangNhap}
          onPress={() => void (cauHinh ? dangNhap() : taiLaiCauHinh())}
          style={({ pressed }) => ({
            marginTop: 28,
            // 48 > 44: vùng chạm tối thiểu, và tay người vừa ở công trường về
            // thì không chính xác như tay ngồi bàn.
            minHeight: 48,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: cauHinh ? m.accent : m.surface2,
            opacity: pressed || dangBamDangNhap ? 0.75 : 1,
          })}
        >
          {dangBamDangNhap ? (
            <ActivityIndicator color={m.accentInk} />
          ) : (
            <Text style={{ fontSize: 16, fontWeight: "600", color: cauHinh ? m.accentInk : m.muted }}>
              {cauHinh ? "Đăng nhập bằng Keycloak" : "Thử lại"}
            </Text>
          )}
        </Pressable>
      ) : null}

      {cauHinh ? (
        <Text style={{ marginTop: 16, fontSize: 12, color: m.muted }} selectable>
          Realm: {cauHinh.issuer}
        </Text>
      ) : null}
    </ScrollView>
  );
}

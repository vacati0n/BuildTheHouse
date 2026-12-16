import { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { guiAnh, LoiGoi, type BienLaiDaGui } from "../../src/api/goi";
import { usePhien } from "../../src/auth/phien";
import { useMau, type BangMau } from "../../src/ui/mau";

/**
 * Chụp hoặc chọn ảnh biên lai rồi đưa lên máy chủ.
 *
 * Đây là lý do app điện thoại tồn tại: chủ nhà đứng ở công trường, vừa chuyển
 * khoản xong, giơ máy chụp cái biên lai. Trên máy tính việc này là chụp bằng
 * điện thoại rồi tự gửi sang máy — ba bước và hay quên ở bước ba.
 *
 * `expo-image-picker` cho cả hai đường, và bắt buộc phải có cả hai:
 * - **Chụp** cho biên lai vừa phát sinh.
 * - **Chọn từ thư viện** cho biên lai đã lỡ chụp bằng app ngân hàng, và cho
 *   ảnh chụp màn hình giao dịch — thứ không chụp lại được bằng máy ảnh.
 *
 * Màn hình này KHÔNG đọc số tiền trong ảnh. Việc đó đang được làm ở cây mã
 * chính; chỗ cắm nằm ở app/api/mobile/bien-lai/route.ts, và `trangThaiDoc`
 * trong JSON trả về là thứ sẽ bật phần giao diện xác nhận lên.
 */
export default function ManBienLai() {
  const m = useMau();
  const inset = useSafeAreaInsets();
  const { layToken } = usePhien();

  const [anh, setAnh] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [ketQua, setKetQua] = useState<BienLaiDaGui | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [dangGui, setDangGui] = useState(false);

  function nhan(kq: ImagePicker.ImagePickerResult) {
    if (kq.canceled || !kq.assets[0]) return;
    setAnh(kq.assets[0]);
    setKetQua(null);
    setLoi(null);
  }

  const tuyChon: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    // Cho cắt ảnh ngay: biên lai chụp vội thường dính cả mặt bàn và tay, cắt
    // bớt ở đây vừa dễ đọc hơn vừa đỡ tốn mạng 3G ngoài công trường.
    allowsEditing: true,
    // 0,7 là chỗ cân: chữ số trên biên lai vẫn sắc, mà ảnh 4 MB xuống còn
    // khoảng 1 MB. Để 1.0 thì ảnh iPhone 12 MP mất gần một phút để lên mạng yếu.
    quality: 0.7,
  };

  async function chup() {
    // Xin quyền ĐÚNG LÚC bấm, không xin lúc mở app: hộp thoại hiện ra ngay
    // sau một hành động có nghĩa thì người ta hiểu vì sao mà bấm Cho phép.
    const quyen = await ImagePicker.requestCameraPermissionsAsync();
    if (!quyen.granted) {
      setLoi("Chưa được phép dùng máy ảnh. Mở Cài đặt của điện thoại để bật lại.");
      return;
    }
    nhan(await ImagePicker.launchCameraAsync(tuyChon));
  }

  async function chon() {
    // iOS 14+ và Android 13+ không cần xin quyền để mở bộ chọn ảnh của hệ
    // thống — người dùng tự chọn đúng tấm nào muốn đưa cho app. Gọi
    // requestMediaLibraryPermissions ở đây chỉ tạo thêm một hộp thoại thừa.
    nhan(await ImagePicker.launchImageLibraryAsync(tuyChon));
  }

  async function gui() {
    if (!anh) return;
    setDangGui(true);
    setLoi(null);
    try {
      setKetQua(
        await guiAnh<BienLaiDaGui>(
          "/api/mobile/bien-lai",
          {
            uri: anh.uri,
            ten: anh.fileName ?? `bien-lai-${Date.now()}.jpg`,
            // `mimeType` thiếu trên vài đường (nhất là ảnh chụp thẳng trên
            // Android). Máy chủ chỉ nhận danh sách kiểu đã biết, nên đoán
            // jpeg là đoán đúng gần như luôn — ảnh máy ảnh đều là jpeg.
            kieu: anh.mimeType ?? "image/jpeg",
          },
          layToken,
        ),
      );
    } catch (err) {
      if (err instanceof LoiGoi && err.hetPhien) return;
      setLoi(err instanceof Error ? err.message : String(err));
    } finally {
      setDangGui(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: m.bg }}
      contentContainerStyle={{ padding: 16, paddingTop: inset.top + 12, paddingBottom: 32 }}
    >
      <Text style={{ fontSize: 20, fontWeight: "700", color: m.ink }}>Biên lai</Text>
      <Text style={{ marginTop: 4, fontSize: 13, color: m.muted, lineHeight: 19 }}>
        Chụp biên lai chuyển khoản, hoặc chọn ảnh đã có trong máy.
      </Text>

      <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
        <Nut m={m} chinh nhan="Chụp ảnh" onPress={() => void chup()} />
        <Nut m={m} nhan="Chọn từ thư viện" onPress={() => void chon()} />
      </View>

      {anh ? (
        <View style={{ marginTop: 18 }}>
          <Image
            source={{ uri: anh.uri }}
            // `contain` chứ không `cover`: biên lai bị cắt mất mép là mất
            // đúng chỗ hay ghi tổng tiền.
            resizeMode="contain"
            style={{
              width: "100%",
              height: 320,
              borderRadius: 12,
              backgroundColor: m.surface2,
              borderWidth: 1,
              borderColor: m.border,
            }}
            accessibilityLabel="Ảnh biên lai vừa chọn"
          />
          <Text style={{ marginTop: 6, fontSize: 12, color: m.muted }}>
            {anh.width}×{anh.height}
            {anh.fileSize ? ` · ${(anh.fileSize / 1024 / 1024).toFixed(1)} MB` : ""}
          </Text>

          <Pressable
            accessibilityRole="button"
            disabled={dangGui}
            onPress={() => void gui()}
            style={{
              marginTop: 12,
              minHeight: 48,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: m.accent,
              opacity: dangGui ? 0.7 : 1,
            }}
          >
            {dangGui ? (
              <ActivityIndicator color={m.accentInk} />
            ) : (
              <Text style={{ fontSize: 16, fontWeight: "600", color: m.accentInk }}>
                Gửi lên máy chủ
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {loi ? (
        <View
          accessibilityRole="alert"
          style={{
            marginTop: 16,
            padding: 14,
            borderRadius: 10,
            backgroundColor: m.dangerSoft,
            borderWidth: 1,
            borderColor: m.danger,
          }}
        >
          <Text style={{ fontWeight: "700", color: m.danger }}>Không gửi được</Text>
          <Text style={{ marginTop: 4, color: m.ink2 }}>{loi}</Text>
        </View>
      ) : null}

      {ketQua ? (
        <View
          accessibilityRole="alert"
          style={{
            marginTop: 16,
            padding: 14,
            borderRadius: 10,
            backgroundColor: m.accentSoft,
            borderWidth: 1,
            borderColor: m.accent,
          }}
        >
          <Text style={{ fontWeight: "700", color: m.ink }}>Ảnh đã lên máy chủ</Text>
          <Text style={{ marginTop: 4, fontSize: 13, color: m.ink2, lineHeight: 19 }}>
            {(ketQua.kichThuoc / 1024).toFixed(0)} KB · {ketQua.tep}
          </Text>
          {ketQua.trangThaiDoc === "chua-doc" ? (
            // Nói thẳng rằng chưa đọc ra số, thay vì im lặng để người dùng
            // ngồi đợi một thẻ xác nhận không bao giờ tới.
            <Text style={{ marginTop: 8, fontSize: 13, color: m.muted, lineHeight: 19 }}>
              Chưa đọc ra số tiền — phần đọc ảnh bằng AI đang được làm riêng. Ảnh đã được giữ
              lại, nên lúc có bộ đọc thì không phải chụp lại.
            </Text>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

function Nut({
  m,
  nhan,
  onPress,
  chinh,
}: {
  m: BangMau;
  nhan: string;
  onPress: () => void;
  chinh?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: chinh ? m.accent : m.surface,
        borderWidth: 1,
        borderColor: chinh ? m.accent : m.border,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Text style={{ fontSize: 15, fontWeight: "600", color: chinh ? m.accentInk : m.ink }}>
        {nhan}
      </Text>
    </Pressable>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
// Dùng lại đúng bộ định dạng của bản web — xem metro.config.js.
import { formatPct, formatShort, formatVnd } from "@web/format";
import { LoiGoi, layJson, type TongQuan } from "../../src/api/goi";
import { usePhien } from "../../src/auth/phien";
import { useMau, type BangMau } from "../../src/ui/mau";

/**
 * Tổng quan — số thật, lấy từ `/api/mobile/summary`.
 *
 * Màn hình này KHÔNG cộng trừ gì cả, đúng quy tắc của README: "mọi con số
 * hiển thị đều đi ra từ lib/finance/". Nó chỉ xếp chỗ và định dạng.
 *
 * Đợt 1 bỏ hẳn biểu đồ. Recharts là thư viện của web (SVG trong DOM), không
 * chạy trên React Native; đưa biểu đồ lên nghĩa là chọn thêm một thư viện vẽ
 * nữa và nuôi nó. Trên màn hình rộng 6 inch, bốn con số đọc được còn hơn một
 * biểu đồ thác nước bị nén.
 */
export default function ManTongQuan() {
  const m = useMau();
  const inset = useSafeAreaInsets();
  const { layToken, dangXuat } = usePhien();

  const [data, setData] = useState<TongQuan | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [dangTai, setDangTai] = useState(true);

  const tai = useCallback(async () => {
    setLoi(null);
    try {
      setData(await layJson<TongQuan>("/api/mobile/summary", layToken));
    } catch (err) {
      // Hết phiên thì không báo lỗi: `(so)/_layout.tsx` đã đẩy về màn hình
      // đăng nhập rồi, hiện thêm một hộp đỏ chỉ làm người dùng tưởng app hỏng.
      if (err instanceof LoiGoi && err.hetPhien) return;
      setLoi(err instanceof Error ? err.message : String(err));
    } finally {
      setDangTai(false);
    }
  }, [layToken]);

  useEffect(() => {
    void tai();
  }, [tai]);

  if (dangTai && !data) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: m.bg }}>
        <ActivityIndicator color={m.accent} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: m.bg }}
      contentContainerStyle={{ padding: 16, paddingTop: inset.top + 12, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl refreshing={dangTai} onRefresh={() => void tai()} tintColor={m.accent} />
      }
    >
      {loi ? (
        <View
          accessibilityRole="alert"
          style={{
            padding: 14,
            borderRadius: 10,
            backgroundColor: m.dangerSoft,
            borderWidth: 1,
            borderColor: m.danger,
          }}
        >
          <Text style={{ fontWeight: "700", color: m.danger }}>Không lấy được số liệu</Text>
          <Text style={{ marginTop: 4, color: m.ink2 }}>{loi}</Text>
        </View>
      ) : null}

      {data ? (
        <>
          <Text style={{ fontSize: 20, fontWeight: "700", color: m.ink }}>{data.duAn.ten}</Text>
          <Text style={{ marginTop: 4, fontSize: 13, color: m.muted }}>
            Ngân sách {formatVnd(data.duAn.nganSach)} · {data.nguoiDung}
            {data.vaiTro === "viewer" ? " (chỉ xem)" : ""}
          </Text>

          <The m={m} nhan="Đã chi" so={data.chiSo.daChi}>
            {data.chiSo.tyLeDaDung !== null ? (
              <Thanh m={m} tyLe={data.chiSo.tyLeDaDung} />
            ) : null}
            <Text style={{ marginTop: 6, fontSize: 13, color: m.muted }}>
              {data.chiSo.conSoVoiNganSach >= 0
                ? `Đã dùng ${formatPct(data.chiSo.tyLeDaDung, 2)} · còn ${formatShort(data.chiSo.conSoVoiNganSach)}`
                : `Vượt ngân sách ${formatShort(-data.chiSo.conSoVoiNganSach)}`}
            </Text>
          </The>

          <The m={m} nhan="Công nợ" so={data.chiSo.congNo} dam={data.chiSo.congNo > 0 ? "warning" : undefined}>
            <Text style={{ fontSize: 13, color: m.muted }}>
              {data.chiSo.soKhoanChuaCoGia > 0
                ? `${data.chiSo.soKhoanChuaCoGia} khoản chưa có giá`
                : "Không có khoản nào chưa có giá"}
            </Text>
          </The>

          <The m={m} nhan="Còn phải trả theo HĐ / dự toán" so={data.chiSo.conPhaiTraHopDong} />

          <The
            m={m}
            nhan="Dự báo khi hoàn thiện"
            so={data.chiSo.duBaoHoanThien}
            dam={data.chiSo.chenhLechHoanThien < 0 ? "danger" : undefined}
          >
            <Text
              style={{
                fontSize: 13,
                color: data.chiSo.chenhLechHoanThien < 0 ? m.danger : m.muted,
              }}
            >
              {data.chiSo.chenhLechHoanThien < 0
                ? `Vượt ${formatShort(-data.chiSo.chenhLechHoanThien)}`
                : `Dư ${formatShort(data.chiSo.chenhLechHoanThien)}`}
            </Text>
          </The>

          {data.canChuY.length > 0 ? (
            <View style={{ marginTop: 20 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: m.ink }}>Cần chú ý</Text>
              {data.canChuY.map((a, i) => (
                <View
                  key={`${a.tieuDe}-${i}`}
                  style={{
                    marginTop: 8,
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: m.surface,
                    borderWidth: 1,
                    borderLeftWidth: 4,
                    borderColor: m.border,
                    borderLeftColor:
                      a.mucDo === "danger" ? m.danger : a.mucDo === "warning" ? m.warning : m.accent,
                  }}
                >
                  <Text style={{ fontWeight: "600", color: m.ink }}>{a.tieuDe}</Text>
                  <Text style={{ marginTop: 2, fontSize: 13, color: m.muted, lineHeight: 19 }}>
                    {a.chiTiet}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={{ marginTop: 20 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: m.ink }}>Chi theo nhóm</Text>
            {data.nhom.map((g) => (
              <View
                key={g.ma}
                style={{
                  flexDirection: "row",
                  alignItems: "baseline",
                  gap: 8,
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: m.border,
                }}
              >
                <Text style={{ flex: 1, color: m.ink2 }} numberOfLines={1}>
                  {g.ma}. {g.ten}
                </Text>
                <Text style={{ color: m.ink, fontVariant: ["tabular-nums"] }}>
                  {formatShort(g.daChi)}
                </Text>
              </View>
            ))}
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => void dangXuat()}
            style={{ marginTop: 28, minHeight: 48, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ color: m.muted, textDecorationLine: "underline" }}>Đăng xuất</Text>
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
}

function The({
  m,
  nhan,
  so,
  dam,
  children,
}: {
  m: BangMau;
  nhan: string;
  so: number;
  dam?: "warning" | "danger";
  children?: React.ReactNode;
}) {
  const mauSo = dam === "danger" ? m.danger : dam === "warning" ? m.warning : m.ink;
  return (
    <View
      style={{
        marginTop: 12,
        padding: 14,
        borderRadius: 12,
        backgroundColor: m.surface,
        borderWidth: 1,
        borderColor: m.border,
      }}
    >
      <Text style={{ fontSize: 13, color: m.muted }}>{nhan}</Text>
      <Text
        style={{
          marginTop: 2,
          marginBottom: children ? 8 : 0,
          fontSize: 26,
          fontWeight: "700",
          color: mauSo,
          // Số tiền phải thẳng cột khi cuộn qua nhiều thẻ.
          fontVariant: ["tabular-nums"],
        }}
      >
        {formatVnd(so)}
      </Text>
      {children}
    </View>
  );
}

function Thanh({ m, tyLe }: { m: BangMau; tyLe: number }) {
  const vuot = tyLe > 1;
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: m.surface2, overflow: "hidden" }}>
      <View
        style={{
          height: 8,
          width: `${Math.min(Math.max(tyLe, 0), 1) * 100}%`,
          backgroundColor: vuot ? m.danger : m.accent,
        }}
      />
    </View>
  );
}

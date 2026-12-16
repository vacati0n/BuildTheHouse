import { Redirect, Tabs } from "expo-router";
import { Text } from "react-native";
import { usePhien } from "../../src/auth/phien";
import { useMau } from "../../src/ui/mau";

/**
 * Thanh tab dưới đáy — đúng chỗ ngón cái với tới.
 *
 * Đợt 1 chỉ có hai mục, và cố ý không dựng sẵn 13 tab trống cho 13 trang của
 * bản web: một tab bấm vào thấy "đang làm" nói dối nhiều hơn là không có tab.
 */
export default function LayoutSo() {
  const m = useMau();
  const { dangTai, daDangNhap } = usePhien();

  // Phiên chết giữa chừng (refresh token bị thu hồi) thì đá về đăng nhập ngay,
  // đừng để người dùng ngồi nhìn một màn hình số cũ không bao giờ tải lại được.
  if (!dangTai && !daDangNhap) return <Redirect href="/dang-nhap" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: m.accent,
        tabBarInactiveTintColor: m.muted,
        tabBarStyle: { backgroundColor: m.surface, borderTopColor: m.border },
      }}
    >
      <Tabs.Screen
        name="tong-quan"
        options={{
          title: "Tổng quan",
          // Dùng emoji thay bộ icon: thêm một gói icon cho hai cái hình là
          // thêm một thứ phải nuôi. Đổi sang icon thật khi có tab thứ tư.
          tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>📊</Text>,
        }}
      />
      <Tabs.Screen
        name="bien-lai"
        options={{
          title: "Biên lai",
          tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>🧾</Text>,
        }}
      />
    </Tabs>
  );
}

import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PhienProvider } from "../src/auth/phien";

export default function Goc() {
  return (
    <SafeAreaProvider>
      {/* Phiên bọc ngoài cùng: mọi màn hình đều cần biết đã đăng nhập chưa,
          và chỉ nên có MỘT nơi giữ token cho cả app. */}
      <PhienProvider>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false }} />
      </PhienProvider>
    </SafeAreaProvider>
  );
}

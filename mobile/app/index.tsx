import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { usePhien } from "../src/auth/phien";
import { useMau } from "../src/ui/mau";

/**
 * Cửa vào: chưa đăng nhập thì sang màn hình đăng nhập, rồi thì vào sổ.
 *
 * Giống `requireSession()` ở layout của bản web — một chỗ duy nhất quyết
 * định, thay vì mỗi màn hình tự kiểm rồi có màn quên kiểm.
 */
export default function Cua() {
  const m = useMau();
  const { dangTai, daDangNhap } = usePhien();

  if (dangTai) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: m.bg }}>
        <ActivityIndicator color={m.accent} />
      </View>
    );
  }
  return <Redirect href={daDangNhap ? "/tong-quan" : "/dang-nhap"} />;
}

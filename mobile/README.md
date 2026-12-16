# App điện thoại — đợt 1

App iOS + Android cho sổ chi phí xây nhà, viết bằng **Expo (React Native)**.

Đợt này **không** port 13 trang của bản web. Nó chỉ chứng minh ba thứ khó nhất
có chạy được không, trước khi đổ công vào:

1. Chụp / chọn ảnh biên lai từ điện thoại.
2. Đăng nhập Keycloak mà không có cookie.
3. Một màn hình số liệu thật (Tổng quan).

Phần nào đã chạy thật, phần nào mới viết xong — xem mục
[Đã chạy tới đâu](#đã-chạy-tới-đâu). Đọc mục đó trước khi tin phần còn lại.

---

## Vì sao Expo, không phải PWA hay Capacitor

Ba hướng đều cân thật, và hai hướng bị loại vì lý do **của chính dự án này**,
không phải vì ưu nhược điểm chung chung.

### Capacitor — loại, vì app này không có bản dựng client để bọc

Capacitor bọc một **thư mục tài sản tĩnh** vào vỏ native. App này không có
thư mục đó, và sẽ không bao giờ có: nó là Next.js App Router chạy Server
Component + Server Action, với Prisma/SQLite nằm trong chính tiến trình máy
chủ. `next build` ra một **máy chủ**, không ra một thư mục HTML. `output:
"export"` thì mất Server Action, tức là mất toàn bộ đường ghi dữ liệu.

Còn một đường nữa: trỏ `server.url` của Capacitor vào máy chủ thật, tức là
app chỉ mở một URL. Nhưng lúc đó:

- Cầm được gì hơn PWA? Một icon ngoài màn hình chính — đúng thứ PWA đã cho.
- Chụp ảnh thì `<input type="file" accept="image/*" capture="environment">`
  trong WebView đã làm được, **không cần plugin Capacitor nào**. Giá trị thật
  của Capacitor là plugin native cho bản đóng gói sẵn, mà bản đó thì không có.
- Tiêm cầu nối native vào một trang tải từ xa nghĩa là **mọi lỗi XSS trên máy
  chủ đều với tới máy ảnh và hệ thống tệp của điện thoại**. Đánh đổi tệ.
- Vẫn cần **máy Mac** để build iOS.
- App Store mục 4.2 ("minimum functionality") từ chối vỏ WebView thuần.

Nói ngắn: Capacitor loại không phải vì nó dở, mà vì kiến trúc server-rendered
của app này làm bay mất đúng cái Capacitor giỏi.

### PWA — loại làm hướng chính, nhưng **giữ lại** làm đường song song

Bản web đã có sẵn `manifest.webmanifest`, `sw.js`, `offline.html`. Thêm công
gần như bằng không, chụp ảnh chạy được trên cả hai hệ, và đăng nhập Keycloak
chạy **y nguyên** vì PWA vẫn là trình duyệt nên cookie `httpOnly` vẫn hoạt
động. Đây là hướng rẻ nhất và nó đã chạy rồi.

Loại làm hướng chính vì ba chỗ, xếp theo mức đau:

1. **Mất phiên trên iOS.** Cookie phiên đặt 30 ngày, nhưng ITP của Safari dọn
   dữ liệu site sau 7 ngày không dùng. Chủ nhà mở sổ mỗi tuần một lần sẽ phải
   đăng nhập lại gần như mỗi lần. Keychain thì không bị dọn.
2. **Không có hàng đợi ngoại tuyến.** Công trường sóng yếu là chuyện bình
   thường. App server-rendered mất sóng là trang trắng; app native giữ được
   tấm ảnh trong máy rồi gửi sau. Đây là lý do nghiệp vụ mạnh nhất.
3. **Cài đặt vòng vo trên iOS**: phải mở Safari → Share → Thêm vào màn hình
   chính. Không có cửa hàng, không cập nhật tự động.

Nên PWA **ở lại** — nó là đường dự phòng khi app điện thoại hỏng, và là cách
duy nhất xem sổ trên máy tính bảng hay máy người khác.

### Expo (React Native) — chọn

Lý do, theo thứ tự quan trọng với dự án này:

1. **Phần code đáng giá nhất vẫn dùng lại được.** README đặt luật: "mọi con số
   hiển thị đều đi ra từ `lib/finance/`". Đó là TypeScript thuần, không dính
   UI, có 188 bài kiểm thử canh. Nó **không bị viết lại** — nó ở lại máy chủ,
   sau `/api/mobile/summary`, và phục vụ cả web lẫn điện thoại. Thứ bị viết
   lại là tầng hiển thị, mà tầng đó vốn là thứ rẻ nhất trong dự án này.
2. **Không cần máy Mac để build iOS.** `eas build --platform ios` build trên
   máy của Expo. Đây là tiêu chí chủ nhà nêu rõ, và chỉ hướng này đạt.
3. **Đăng nhập Keycloak có đường đi đàng hoàng**: `expo-auth-session` mở cửa
   sổ đăng nhập của hệ điều hành (ASWebAuthenticationSession / Chrome Custom
   Tabs), PKCE S256, nhận lại qua deep link; `expo-secure-store` cất token vào
   Keychain/Keystore. Không phải tự dựng cái nào.
4. **Chụp ảnh là việc của hệ điều hành**, qua `expo-image-picker` — kể cả
   quyền, kể cả bộ chọn ảnh, kể cả cắt ảnh.
5. **Một mình nuôi được.** Cùng ngôn ngữ (TypeScript), cùng React, cùng cách
   nghĩ. Không phải học Swift hay Kotlin.

Giá phải trả, nói thẳng: **tầng giao diện là codebase thứ hai**. Tailwind
không chạy, Recharts không chạy, Server Action không chạy. Đổi một nhãn thì
phải sửa hai chỗ. Đó là cái giá đã biết trước, không phải điều bất ngờ.

---

## Chạy thử trên máy

### Cần có

| Thứ | iOS | Android |
| --- | --- | --- |
| Node 20+ | ✓ | ✓ |
| Máy Mac + Xcode | chỉ để chạy **máy ảo iOS** | không |
| Android Studio (SDK + emulator) | không | chỉ để chạy **máy ảo Android** |
| Điện thoại thật + app **Expo Go** | ✓ (không cần Mac) | ✓ |
| Máy Mac để **build** bản cài | **không** — EAS build trên mây | không |

Chạy thử trên **điện thoại thật bằng Expo Go** thì **không cần Mac, không cần
Android Studio**. Đó là đường nhanh nhất.

### Bước 0 — hạ tầng (một lần)

```bash
cd backend/infra && docker compose up -d
cd ../.. && bash backend/infra/keycloak/setup-mobile-client.sh
```

Script thứ hai **bắt buộc**. Keycloak chỉ nạp `realm-xaynha-dev.json` đúng một
lần lúc container sinh ra, nên máy nào đã dựng Keycloak từ trước thì sửa file
realm là vô ích. Chưa chạy script thì Keycloak từ chối ngay ở màn hình đăng
nhập với **"Tham số không hợp lệ: redirect_uri"**.

> Script đọc `KEYCLOAK_ADMIN` / `KEYCLOAK_ADMIN_PASSWORD` từ
> `backend/infra/.env`. Chạy từ một git worktree (không có `.env`) thì truyền
> bằng biến môi trường — xem đầu file script.

### Bước 1 — máy chủ Next.js

`.env` ở thư mục gốc cần:

```
APP_URL="http://localhost:3001"
KEYCLOAK_ISSUER="http://localhost:8080/realms/xaynha"
KEYCLOAK_CLIENT_ID="xaynha-web"
```

```bash
npm run db:push && npm run db:seed
npx next dev --port 3001
```

Cổng 3001 chứ không 3000: 3000 đang có dev server khác.

### Bước 2 — app điện thoại

```bash
cd mobile
npm install
npx expo start
```

Rồi chọn đường:

**a) Điện thoại thật (Expo Go) — nhanh nhất, không cần Mac**

Quét mã QR bằng camera (iOS) hoặc app Expo Go (Android). App tự tìm ra địa chỉ
máy chủ từ IP của máy đang chạy Metro — xem `src/cau-hinh.ts`.

⚠️ **Keycloak phải với tới được từ điện thoại.** `docker-compose.yml` đang bind
`127.0.0.1:8080`, nên điện thoại trong cùng Wi‑Fi **không** gọi được. Xem
[Chỗ còn hở](#chỗ-còn-hở).

**b) Máy ảo Android**

```bash
adb reverse tcp:3001 tcp:3001
adb reverse tcp:8080 tcp:8080
npx expo start --android
```

`adb reverse` làm `localhost` trên máy ảo trỏ về máy thật, nên **không vướng**
chuyện bind 127.0.0.1 ở trên, và `issuer` khớp đúng `KC_HOSTNAME` của Keycloak.
Đây là đường ít trục trặc nhất. Đặt `expo.extra.mayChu` trong `app.json` thành
`"http://localhost:3001"` khi đi đường này.

**c) Máy ảo iOS (cần Mac)**

```bash
npx expo start --ios
```

Máy ảo iOS dùng chung mạng với máy Mac nên `localhost` chạy thẳng. Đặt
`expo.extra.mayChu` = `"http://localhost:3001"`.

**d) Trình duyệt — chỉ để xem giao diện nhanh**

```bash
npm run web      # cổng 3102
```

Cổng 3102 là cố ý: nó đã nằm sẵn trong `redirectUris` của realm, nên thử được
luồng đăng nhập mà **không cần** chạy `setup-mobile-client.sh`. Bản web dùng
`localStorage` thay Keychain — **không an toàn**, chỉ để chạy thử.

### Build bản cài

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview   # ra file .apk
eas build --platform ios --profile preview       # cần tài khoản Apple Developer
```

Android ra `.apk` cài thẳng được. iOS **bắt buộc** tài khoản Apple Developer
(99 USD/năm) kể cả khi chỉ cài cho nhà mình — đó là luật của Apple, không phải
giới hạn của Expo. Không cần Mac: EAS build trên máy của Expo.

Chưa có `eas.json` trong đợt này.

---

## Đã chạy tới đâu

| Việc | Trạng thái |
| --- | --- |
| Gói Android build ra được (1.174 module, 2,6 MB) | ✅ chạy thật |
| `lib/format.ts` của bản web nằm trong gói Android | ✅ chạy thật — kiểm bằng chuỗi `tỷ` trong bundle |
| `tsc --noEmit` cho cả `mobile/` và bản web | ✅ sạch |
| `/api/mobile/cau-hinh` trả issuer thật | ✅ chạy thật |
| `/api/mobile/*` từ chối khi không có token | ✅ chạy thật (401) |
| `/api/mobile/*` từ chối token `alg: none` tự phong `owner` | ✅ chạy thật (401) |
| Kiểm chữ ký token (27 unit test) | ✅ chạy thật |
| Số Tổng quan khớp từng đồng với mục 9 | ✅ chạy thật (unit test) |
| Keycloak **từ chối** `xaynha://dang-nhap` khi chưa vá | ✅ xác nhận thật |
| Keycloak **nhận** đúng request PKCE của app ở URI đã khai | ✅ xác nhận thật |
| **Đăng nhập thật tới cùng** (gõ mật khẩu → quay về → có token) | ❌ **CHƯA CHẠY THỬ** |
| **Chụp ảnh trên điện thoại thật** | ❌ **CHƯA CHẠY THỬ** |
| **Màn hình Tổng quan hiện số trên điện thoại** | ❌ **CHƯA CHẠY THỬ** |

Ba dòng cuối chưa chạy vì máy làm việc **không có Android SDK, không có Java,
không có Mac**, và mật khẩu tài khoản thử nằm trong `backend/infra/.env` — file
mà đợt này không được đụng tới. Code đã viết xong và biên dịch sạch, nhưng
**chưa ai bấm nút thật**. Đừng đọc "biên dịch sạch" thành "chạy được".

---

## Luồng đăng nhập

```
app  ──1── GET /api/mobile/cau-hinh ──────────────▶ Next.js
     ◀───── { issuer, clientId }

app  ──2── mở cửa sổ đăng nhập CỦA HỆ ĐIỀU HÀNH ──▶ Keycloak
           (ASWebAuthenticationSession / Custom Tabs)
           code_challenge = S256(verifier)

     ◀──3── xaynha://dang-nhap?code=...&state=...   deep link

app  ──4── POST /token (code + code_verifier) ────▶ Keycloak
     ◀───── access + refresh + id token
           ↓ cất vào Keychain / Keystore

app  ──5── GET /api/mobile/summary                ──▶ Next.js
           Authorization: Bearer <access>            ↓ kiểm CHỮ KÝ qua JWKS
     ◀───── số liệu                                  ↓ realm_access → owner/viewer
```

Khác bản web ở bốn chỗ, và mỗi chỗ đều có lý do:

| | Web | Điện thoại |
| --- | --- | --- |
| Giữ phiên | cookie `httpOnly` → bảng `AuthSession` | token trong Keychain/Keystore |
| Ai nói chuyện với Keycloak | máy chủ Next.js | chính app |
| Kiểm chữ ký token | **không** (token đến thẳng từ Keycloak) | **có, bắt buộc** |
| Làm mới token | `lib/oidc-session.ts` | `src/auth/phien.tsx` |

Chỗ thứ ba là chỗ dễ sai nhất. `DECISIONS.md` có hẳn một mục giải thích vì sao
bản web **không** kiểm chữ ký, và lý do đó vẫn đúng — nhưng nó **đảo ngược** ở
đường điện thoại: token giờ đi vào từ ngoài mạng, do một chương trình mình
không kiểm soát gửi tới. Không kiểm là ai cũng tự bịa được một JWT có
`realm_access.roles = ["owner"]`. `lib/mobile-auth.ts` kiểm, và
`tests/unit/mobile-auth.test.ts` có 16 bài, gần hết là các ca **từ chối**.

Chuyện làm mới token cũng được chép sang nguyên vẹn, kể cả **cái bẫy**: realm
bật `revokeRefreshToken` với `maxReuse: 0`, nên hai lần làm mới song song sẽ
giết phiên. Bản web sửa bằng một `Map` giữ lần đang chạy; `src/auth/phien.tsx`
làm đúng vậy bằng một `useRef`. Lỗi này không tự biến mất khi đổi framework.

---

## Dùng lại được bao nhiêu

| Tầng | Dùng lại | Cách |
| --- | --- | --- |
| `lib/finance/` (~1.400 dòng, 188 test) | **100%** | ở lại máy chủ, phục vụ qua `/api/mobile/summary` |
| `lib/parse/`, `lib/chat/` | **100%** | như trên, khi port màn hình Nhập nhanh |
| `lib/format.ts` | **100%** | `import ... from "@web/format"` — metro trỏ thẳng sang `../lib`, xem `metro.config.js` |
| Bảng màu / design token | ~90% | **chép** sang `src/ui/mau.ts` (CSS variable không chạy ở RN) |
| Prisma + Server Action | 100% | ở lại máy chủ, không đổi |
| **Component giao diện** (~40 tệp) | **0%** | viết lại — không có `div`, không Tailwind |
| **Biểu đồ** (Recharts, 4 tệp) | **0%** | Recharts là SVG-trong-DOM |

Tính theo dòng: khoảng **70% code viết một lần dùng cho cả hai**, 30% (tầng
hiển thị) là hai bản. Và 70% đó là phần khó, phần đã được kiểm thử, phần sai
thì ra tiền sai.

### Ước lượng công còn lại

| Việc | Ước |
| --- | --- |
| 11 trang còn lại (danh sách, lọc, form sửa) | 8–12 ngày |
| Server Action → REST cho đường **ghi** (hiện mới có đường đọc) | 3–4 ngày |
| Biểu đồ (chọn + dựng `victory-native` hoặc SVG tay) | 2–3 ngày |
| Hàng đợi ngoại tuyến cho ảnh biên lai | 2–3 ngày |
| `eas.json`, icon, splash, ký bản cài, đưa lên store | 2–4 ngày |
| **Cộng** | **17–26 ngày** |

Việc nặng nhất **không** nằm ở màn hình mà ở dòng thứ hai: toàn bộ đường ghi
dữ liệu hiện là Server Action, mà Server Action chỉ gọi được từ React trong
Next.js. Điện thoại cần REST tương đương cho từng thao tác ghi.

---

## Chỗ còn hở

Theo mức đau, đau nhất trước.

1. **Điện thoại thật không với tới Keycloak.** `docker-compose.yml` bind
   `127.0.0.1:8080`, nên chỉ máy chủ gọi được. Máy ảo Android thoát bằng
   `adb reverse`; **iPhone thật thì không có đường**. Sửa đúng là đổi binding
   sang `0.0.0.0:8080` **và** đổi `KC_HOSTNAME` sang địa chỉ LAN — hai thứ
   phải đi cùng nhau, vì `KC_HOSTNAME` quyết định `issuer` ghi trong token và
   các URL trong tài liệu discovery. Đợt này **không làm**, vì phải tạo lại
   container Keycloak, mà tạo lại là mất sạch tài khoản đã có.

2. **Chưa có hàng đợi ngoại tuyến.** Mất sóng lúc bấm "Gửi lên máy chủ" là mất
   luôn, chỉ hiện lỗi. Đúng ra phải ghi ảnh vào hàng đợi trong máy rồi tự gửi
   lại. Đây là lý do nghiệp vụ chính để làm app native, mà đợt 1 chưa làm.

3. **Ảnh biên lai chưa gắn vào khoản chi nào.** `/api/mobile/bien-lai` ghi tệp
   vào `public/uploads/bien-lai/` rồi trả metadata, hết. Bảng `Attachment`
   trong Prisma bắt buộc có `expenseId`, mà ảnh chụp trước khi có khoản chi
   thì chưa có. Đợt này **cố ý không sửa schema** để không giẫm lên agent đang
   làm phần đọc ảnh ở cây mã chính. Hệ quả: ảnh tải lên **không được dọn** và
   không ai tham chiếu tới. Phải xử lý trước khi dùng thật.

4. **Bảng màu bị chép làm hai bản.** `src/ui/mau.ts` chép số từ
   `app/globals.css`. Đổi màu ở web mà quên sửa đây thì hai bên lệch nhau âm
   thầm. Trả nợ bằng cách đưa token màu ra một tệp TS dùng chung, giống hệt
   cách `lib/format.ts` đang được dùng chung.

5. **Chưa có bài kiểm thử nào chạy trên app điện thoại.** Bản web có 53 bài
   e2e; `mobile/` có **0**. `tsc` sạch và gói build được chỉ nói code hợp lệ,
   không nói nó đúng.

6. **CORS mở cho `localhost` ở chế độ dev** (`lib/mobile-cors.ts`). Chỉ phục
   vụ `npm run web`; đã khoá ở production và chỉ nhận `localhost`/`127.0.0.1`.
   App thật không cần nó. Bỏ được thì bỏ.

7. **`tsconfig.json` ở thư mục gốc phải loại trừ `mobile`.** Không loại thì
   TypeScript của bản web nhặt luôn type của React Native, và `FormData` của
   RN (không có `.get`) đè lên `FormData` của DOM. Lỗi hiện ra ở
   `app/api/mobile/bien-lai/route.ts`, một chỗ chẳng liên quan gì tới nguyên
   nhân.

8. **`id_token` không được cất.** Nên chưa đăng xuất khỏi Keycloak được (cần
   `id_token_hint`); `dangXuat()` mới chỉ xoá token trong máy. Phiên trình
   duyệt của hệ điều hành vẫn còn — tiện khi mở app hằng ngày, nhưng sai khi
   muốn đổi tài khoản.

---

## Bản đồ tệp

```
mobile/
  app/
    _layout.tsx           bọc PhienProvider
    index.tsx             cửa vào: chưa đăng nhập → /dang-nhap
    dang-nhap.tsx         một nút, không có ô mật khẩu
    (so)/_layout.tsx      thanh tab
    (so)/tong-quan.tsx    ◀ màn hình số liệu thật
    (so)/bien-lai.tsx     ◀ chụp / chọn ảnh
  src/
    cau-hinh.ts           địa chỉ máy chủ nhìn từ điện thoại
    auth/kho.ts           Keychain / Keystore
    auth/phien.tsx        ◀ PKCE, deep link, làm mới token
    api/goi.ts            fetch có Bearer
    ui/mau.ts             bảng màu (chép từ globals.css)
  metro.config.js         nối `@web/*` sang `../lib`
```

Phía bản web, đợt này thêm:

```
lib/mobile-auth.ts                   kiểm chữ ký token qua JWKS
lib/mobile-dto.ts                    Summary → JSON cho điện thoại
lib/mobile-cors.ts                   CORS chỉ ở dev
app/api/mobile/cau-hinh/route.ts     issuer + clientId
app/api/mobile/summary/route.ts      số Tổng quan
app/api/mobile/bien-lai/route.ts     nhận ảnh (KHÔNG đọc ảnh)
tests/unit/mobile-auth.test.ts       16 bài
tests/unit/mobile-dto.test.ts        11 bài
backend/infra/keycloak/setup-mobile-client.sh
```

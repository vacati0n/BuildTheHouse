/**
 * BẢN MẪU — kiểm tra nhanh cấu hình Entra External ID, không cần trình duyệt.
 *
 *   npx tsx scripts/entra-smoke.ts
 *
 * Chạy được ngay cả khi CHƯA có tenant: lúc đó nó nói đúng biến nào còn
 * thiếu rồi dừng, thay vì đổ một đống lỗi mạng. Có tenant rồi thì nó đối
 * chiếu các endpoint mà `lib/entra.ts` tự dựng với bản metadata thật mà
 * Microsoft công bố — đây là chỗ sai nhiều nhất khi dựng lần đầu, và cũng là
 * loại sai mà trình duyệt chỉ báo lại bằng một trang trắng.
 *
 * Script này CHỈ ĐỌC. Nó không tạo tenant, không tạo app registration, không
 * sửa gì trên Azure.
 */

const need = ["ENTRA_TENANT_NAME", "ENTRA_TENANT_ID", "ENTRA_CLIENT_ID"] as const;

function doc(): void {
  console.log(`
Chưa cấu hình xong. Các bước dựng tenant nằm ở DECISIONS-ENTRA.md, mục
"Hướng dẫn dựng từng bước". Tóm tắt:

  1. portal.azure.com → tạo Microsoft Entra External ID tenant (loại
     "External"). CHỌN VÙNG CHO KỸ: không đổi được sau khi tạo.
  2. entra.microsoft.com → chuyển sang tenant vừa tạo → App registrations
     → New registration.
     - Loại nền tảng: "Mobile and desktop applications" (public client),
       redirect URI http://localhost:3200/api/auth/entra-callback
       (hoặc "Web" + client secret, xem ghi chú 4 ở đầu lib/entra.ts).
  3. App roles → tạo hai vai trò, Value đúng chữ thường: owner, viewer.
  4. External Identities → User flows → tạo flow "Sign up and sign in",
     bật Email with password, gắn app vừa đăng ký vào flow.
  5. Enterprise applications → app vừa tạo → Users and groups → gán vai trò
     cho tài khoản thử.
  6. Điền ENTRA_* vào .env rồi chạy lại script này.
`);
}

async function main(): Promise<void> {
  const thieu = need.filter((k) => !process.env[k]);
  if (thieu.length) {
    console.log(`✗ Thiếu biến môi trường: ${thieu.join(", ")}`);
    doc();
    process.exitCode = 1;
    return;
  }

  // Import sau khi đã kiểm biến, để thông báo thiếu cấu hình đi trước lỗi
  // "server-only" nếu có ai chạy nhầm chỗ.
  const { entraConfig, entraEndpoints, entraRedirectUri, buildEntraAuthUrl, newState, newVerifier } =
    await import("../lib/entra.js");

  const cfg = entraConfig();
  if (!cfg) {
    console.log("✗ entraConfig() trả null dù đã có biến — kiểm tra lại chính tả tên biến.");
    process.exitCode = 1;
    return;
  }

  const ep = entraEndpoints(cfg);
  console.log(`Tenant   : ${cfg.tenantName}.ciamlogin.com`);
  console.log(`Client   : ${cfg.clientId}`);
  console.log(`Bí mật   : ${cfg.clientSecret ? "có (đăng ký kiểu Web)" : "không (public client + PKCE)"}`);
  console.log(`Quay về  : ${entraRedirectUri()}`);
  console.log("");

  // --- 1. metadata thật -------------------------------------------------
  console.log(`→ Đọc ${ep.discovery}`);
  let meta: Record<string, unknown>;
  try {
    const res = await fetch(ep.discovery, { cache: "no-store" });
    if (!res.ok) {
      console.log(`✗ Metadata trả ${res.status}. Sai tên tenant hoặc sai tenant id.`);
      process.exitCode = 1;
      return;
    }
    meta = (await res.json()) as Record<string, unknown>;
  } catch (err) {
    console.log(`✗ Không gọi được metadata: ${String(err)}`);
    process.exitCode = 1;
    return;
  }
  console.log("✓ Đọc được metadata");

  // --- 2. đối chiếu endpoint tự dựng -----------------------------------
  const canKiem: Array<[string, string, unknown]> = [
    ["issuer", ep.issuer, meta.issuer],
    ["authorization_endpoint", ep.authorize, meta.authorization_endpoint],
    ["token_endpoint", ep.token, meta.token_endpoint],
    ["end_session_endpoint", ep.logout, meta.end_session_endpoint],
  ];
  let lech = 0;
  for (const [ten, tuDung, thuc] of canKiem) {
    if (typeof thuc === "string" && thuc.split("?")[0] === tuDung) {
      console.log(`✓ ${ten} khớp`);
    } else {
      lech++;
      console.log(`✗ ${ten} LỆCH\n    lib/entra.ts dựng : ${tuDung}\n    Microsoft công bố : ${String(thuc)}`);
    }
  }

  // PKCE S256 phải có mặt, không thì cả thiết kế không-bí-mật sụp.
  const pkce = meta.code_challenge_methods_supported;
  if (Array.isArray(pkce) && pkce.includes("S256")) {
    console.log("✓ Tenant hỗ trợ PKCE S256");
  } else {
    lech++;
    console.log(`✗ Tenant KHÔNG công bố PKCE S256 (${JSON.stringify(pkce)})`);
  }

  // --- 3. in thử địa chỉ đăng nhập -------------------------------------
  const url = new URL(buildEntraAuthUrl({ state: newState(), verifier: newVerifier() }));
  console.log("\nĐịa chỉ đăng nhập sẽ dùng (mở bằng tay để thử nốt phần giao diện):");
  console.log(url.toString());
  console.log("\nKiểm nhanh tham số:");
  for (const k of ["scope", "response_type", "response_mode", "code_challenge_method"]) {
    console.log(`  ${k} = ${url.searchParams.get(k)}`);
  }
  if (!url.searchParams.get("scope")?.includes("offline_access")) {
    lech++;
    console.log("✗ scope thiếu offline_access — sẽ không có refresh token");
  }

  console.log(
    lech === 0
      ? "\n✓ Cấu hình nhất quán. Bước tiếp: mở địa chỉ trên, đăng ký một tài khoản, rồi xem app có nhận đúng vai trò không."
      : `\n✗ ${lech} chỗ lệch — sửa trước khi thử trên trình duyệt.`,
  );
  if (lech > 0) process.exitCode = 1;
}

void main();

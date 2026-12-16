import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { callerFromRequest } from "@/lib/mobile-auth";
import { corsHeaders, preflight } from "@/lib/mobile-cors";
import { oidcEnabled } from "@/lib/oidc";

/**
 * Nhận ảnh biên lai chụp từ điện thoại.
 *
 * PHẠM VI: route này chỉ **cầm lấy tấm ảnh**. Nó không đọc ra số tiền, và cố
 * ý không đọc. Việc đọc ảnh bằng AI đang được làm ở cây mã chính; viết thêm
 * một bộ đọc thứ hai ở đây là tạo ra hai nơi cùng quyết định "biên lai này
 * bao nhiêu tiền", rồi tới lúc hai nơi trả lời khác nhau thì không ai biết
 * tin bên nào.
 *
 * CHỖ CẮM cho bộ đọc đó: sau khi `writeFile` xong, gọi nó với `duongDan` rồi
 * trả thêm bản nháp vào trường `banNhap` của JSON. App điện thoại đã chừa sẵn
 * chỗ hiển thị: `trangThaiDoc` khác `"chua-doc"` thì màn hình Biên lai hiện
 * thẻ xác nhận thay vì dòng "ảnh đã lên máy chủ".
 *
 * Và dù sau này cắm gì vào thì vẫn giữ đúng nguyên tắc của `/chat`: bot không
 * bao giờ tự ghi vào sổ, người bấm Lưu mới ghi.
 */

export const dynamic = "force-dynamic";

/** 12 MB. Ảnh iPhone chụp thẳng khoảng 2–5 MB; 12 đủ rộng mà vẫn chặn được
 *  người lỡ chọn nhầm một đoạn video. */
const TOI_DA_BYTE = 12 * 1024 * 1024;

const KIEU_CHO_PHEP = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

const DUOI: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/heif": ".heif",
};

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function POST(req: Request) {
  const cors = corsHeaders(req);
  const tuChoi = (status: number, loi: string) =>
    NextResponse.json({ loi }, { status, headers: cors });

  if (!oidcEnabled()) {
    return tuChoi(503, "Máy chủ đang chạy chế độ mật khẩu, chưa bật Keycloak");
  }

  const caller = await callerFromRequest(req);
  if (!caller) return tuChoi(401, "Token không hợp lệ hoặc đã hết hạn");
  // Giống `requireOwner()` của bản web: người chỉ có quyền xem không được
  // thêm dữ liệu, và ảnh biên lai là dữ liệu.
  if (caller.role !== "owner") return tuChoi(403, "Chỉ chủ nhà mới ghi được");

  // Không chú kiểu `FormData` cho biến này: trong dự án có cả kiểu `FormData`
  // của DOM lẫn của undici, và hai cái không gán cho nhau được. Để TypeScript
  // tự suy ra từ `req.formData()` là khớp đúng cái đang dùng.
  let form;
  try {
    form = await req.formData();
  } catch {
    return tuChoi(400, "Thân yêu cầu không phải multipart/form-data");
  }

  const anh = form.get("anh");
  if (!(anh instanceof File)) return tuChoi(400, "Thiếu trường 'anh'");

  const kieu = anh.type || "application/octet-stream";
  if (!KIEU_CHO_PHEP.has(kieu)) return tuChoi(415, `Không nhận kiểu tệp ${kieu}`);
  if (anh.size === 0) return tuChoi(400, "Tệp rỗng");
  if (anh.size > TOI_DA_BYTE) {
    return tuChoi(413, `Ảnh ${(anh.size / 1024 / 1024).toFixed(1)} MB, quá 12 MB`);
  }

  const id = randomUUID();
  // Tên tệp do điện thoại gửi lên KHÔNG được dùng để đặt tên trên đĩa: nó là
  // chuỗi người ngoài kiểm soát, và một cái tên kiểu "../../.env" ghi ra chỗ
  // không ngờ tới. Tên thật chỉ giữ lại trong JSON trả về để còn đối chiếu.
  const ten = `${id}${DUOI[kieu] ?? ".bin"}`;

  // Cùng thư mục `public/uploads/` mà .gitignore đã chừa sẵn, nên ảnh biên
  // lai không bao giờ lọt vào git.
  const thuMuc = path.join(process.cwd(), "public", "uploads", "bien-lai");
  await mkdir(thuMuc, { recursive: true });
  const duongDan = path.join(thuMuc, ten);
  await writeFile(duongDan, Buffer.from(await anh.arrayBuffer()));

  console.log(`[bien-lai] ${caller.username} tải lên ${ten} (${anh.size} byte)`);

  return NextResponse.json(
    {
      id,
      tep: ten,
      url: `/uploads/bien-lai/${ten}`,
      tenGoc: anh.name || null,
      kieu,
      kichThuoc: anh.size,
      // Chỗ cắm: bộ đọc ảnh đổi giá trị này và thêm `banNhap`.
      trangThaiDoc: "chua-doc" as const,
      nhanLuc: new Date().toISOString(),
    },
    { status: 201, headers: cors },
  );
}

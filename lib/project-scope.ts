import { AsyncLocalStorage } from "node:async_hooks";
import type { PrismaClient } from "@prisma/client";

/**
 * Chốt chặn tách dữ liệu giữa các gia chủ.
 *
 * Vấn đề: có 111 lời gọi `prisma.<model>.<op>` rải khắp `app/` và `lib/`. Nếu
 * cách duy nhất để đúng là "nhớ thêm `where: { projectId }`" thì sẽ có chỗ
 * quên, và một chỗ quên là gia chủ này đọc được sổ tiền của gia chủ kia.
 *
 * Cách làm: một Prisma client extension bọc MỌI thao tác của MỌI model.
 *  - Model mang `projectId` → tự chèn `AND: [{ projectId }]` vào `where`, tự
 *    điền `projectId` vào `data` khi tạo.
 *  - `Project` → lọc bằng chính `id` của nó.
 *  - Gọi mà CHƯA có ngữ cảnh dự án → NÉM LỖI, không trả dữ liệu của ai cả.
 *
 * Nguyên tắc: thà hỏng to lúc chạy test còn hơn im lặng trả nhầm dữ liệu.
 *
 * Những chỗ chốt này KHÔNG với tới được, ghi ở cuối file.
 */

/**
 * 14 model mang cột `projectId` (16 model, trừ `Project` và `AuthSession`).
 *
 * `Invite` nằm ở đây chứ không nằm cùng `Membership` trong tầng danh tính, dù
 * nó cũng là chuyện "ai vào dự án nào". Lý do: chỉ ĐÚNG MỘT câu hỏi về lời mời
 * đi ngang mọi dự án — "hash này thuộc dự án nào" — và câu đó đã có lối đi
 * riêng bằng `unscopedPrisma`, y như `ShareLink.token`. Mọi câu còn lại (liệt
 * kê, thu hồi, dọn link hết hạn) đều nằm GỌN trong một dự án, nên để lớp bọc
 * lọc giúp thì chủ nhà A không có đường thu hồi lời mời của chủ nhà B, kể cả
 * khi biết id. Xếp nó vào tầng danh tính là tự tay bỏ chốt đó đi.
 */
export const SCOPED_MODELS = [
  "CategoryGroup",
  "Item",
  "Vendor",
  "Contract",
  "Milestone",
  "Variation",
  "Expense",
  "ExpenseAllocation",
  "Attachment",
  "PlanLine",
  "AuditLog",
  "KeywordRule",
  "ShareLink",
  "Invite",
] as const;

const SCOPED = new Set<string>(SCOPED_MODELS);

/**
 * Tầng danh tính — cố ý KHÔNG lọc theo dự án, vì đây chính là chỗ người ta
 * TÌM RA mình thuộc dự án nào. Lọc ở đây là con gà và quả trứng.
 */
export const IDENTITY_MODELS = ["Account", "Membership", "AuthSession"] as const;

const IDENTITY = new Set<string>(IDENTITY_MODELS);

const PROJECT = "Project";

/** Thao tác nhận `where`. */
const WHERE_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
  "count",
  "aggregate",
  "groupBy",
]);

/** Thao tác nhận `data` và tạo dòng mới. */
const CREATE_OPS = new Set(["create", "createMany", "createManyAndReturn"]);

export class MissingProjectContextError extends Error {
  constructor(
    readonly model: string,
    readonly operation: string,
  ) {
    super(
      `Thiếu ngữ cảnh dự án: gọi prisma.${lower(model)}.${operation}() mà chưa ` +
        `biết đang làm cho dự án nào. Bọc lời gọi trong withProject(projectId, …) ` +
        `hoặc dùng projectDb(projectId).`,
    );
    this.name = "MissingProjectContextError";
  }
}

export class WrongProjectWriteError extends Error {
  constructor(model: string, got: string, expected: string) {
    super(
      `Ghi sai dự án: ${model} mang projectId "${got}" trong khi ngữ cảnh đang ` +
        `là "${expected}".`,
    );
    this.name = "WrongProjectWriteError";
  }
}

function lower(model: string): string {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

const als = new AsyncLocalStorage<string>();

/**
 * Chạy `fn` với dự án đang mở là `projectId`. Mọi lời gọi Prisma bên trong đều bị lọc.
 *
 * Luôn trả về Promise, và CỐ Ý `await fn()` ở bên trong. Lý do: `PrismaPromise`
 * lười — câu truy vấn chỉ thật sự chạy lúc có người `await` nó. Nếu `withProject`
 * chỉ trả thẳng promise ra ngoài thì `withProject(id, () => prisma.expense.findMany())`
 * sẽ chạy câu truy vấn SAU KHI ngữ cảnh đã đóng, và ném "thiếu ngữ cảnh" — một
 * lỗi khó hiểu đến vô lý. `await` ở đây giữ câu truy vấn nằm trong ngữ cảnh.
 */
export function withProject<T>(projectId: string, fn: () => T | Promise<T>): Promise<T> {
  if (!projectId) throw new Error("withProject() cần một projectId không rỗng.");
  return als.run(projectId, async () => await fn());
}

/** Dự án đang mở, hoặc `undefined` nếu đang ở ngoài mọi `withProject`. */
export function currentProjectId(): string | undefined {
  return als.getStore();
}

type AnyArgs = Record<string, unknown>;

function addWhere(where: unknown, field: string, projectId: string): AnyArgs {
  const base = (where ?? {}) as AnyArgs;
  const prev = base.AND;
  const and = prev === undefined ? [] : Array.isArray(prev) ? [...prev] : [prev];
  // Nối bằng AND chứ không ghi đè khoá `projectId` của người gọi: nếu họ đã tự
  // lọc theo một dự án khác thì kết quả phải là RỖNG, không phải là dữ liệu của
  // dự án đang mở.
  and.push({ [field]: projectId });
  return { ...base, AND: and };
}

function addData(data: unknown, model: string, projectId: string): unknown {
  const stamp = (row: unknown): AnyArgs => {
    const r = (row ?? {}) as AnyArgs;
    const got = r.projectId;
    if (typeof got === "string" && got !== projectId) {
      throw new WrongProjectWriteError(model, got, projectId);
    }
    return { ...r, projectId };
  };
  if (Array.isArray(data)) return data.map(stamp);
  return stamp(data);
}

/**
 * Bọc một `PrismaClient` để mọi thao tác đều bị lọc theo dự án mà
 * `getProjectId()` trả về.
 *
 * Kiểu trả về cố ý vẫn là `PrismaClient`: 111 chỗ gọi hiện có không phải đổi
 * một dòng kiểu nào, và đợt sau chỉ cần thêm ngữ cảnh chứ không phải sửa chữ
 * ký. Phần ép kiểu nằm gọn ở đây, một chỗ, đọc được.
 */
export function scopeToProject<T extends PrismaClient>(
  client: T,
  getProjectId: () => string | undefined,
): T {
  const extended = client.$extends({
    name: "project-scope",
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          const field = model === PROJECT ? "id" : SCOPED.has(model) ? "projectId" : null;

          // Tầng danh tính và mọi model lạ: đi thẳng.
          if (field === null) {
            if (!IDENTITY.has(model)) {
              throw new Error(
                `Model ${model} chưa được phân loại trong lib/project-scope.ts — ` +
                  `thêm nó vào SCOPED_MODELS hoặc IDENTITY_MODELS trước khi dùng.`,
              );
            }
            return query(args);
          }

          const projectId = getProjectId();
          if (!projectId) throw new MissingProjectContextError(model, operation);

          const a = { ...(args as AnyArgs) };

          if (operation === "upsert") {
            a.where = addWhere(a.where, field, projectId);
            if (field === "projectId") a.create = addData(a.create, model, projectId);
            return query(a);
          }

          if (CREATE_OPS.has(operation)) {
            // `Project.create` không tự gắn được gì: id do database sinh.
            if (field === "projectId") a.data = addData(a.data, model, projectId);
            return query(a);
          }

          if (WHERE_OPS.has(operation)) {
            a.where = addWhere(a.where, field, projectId);
            return query(a);
          }

          // Thao tác chưa biết mặt. Ném, đừng đoán: một thao tác lọt qua đây
          // không lọc là một lỗ rò, mà im lặng thì không ai thấy.
          throw new Error(
            `Thao tác Prisma chưa được phân loại: ${model}.${operation}. ` +
              `Bổ sung vào WHERE_OPS hoặc CREATE_OPS trong lib/project-scope.ts.`,
          );
        },
      },
    },
  });

  return extended as unknown as T;
}

/** Client đã chốt sẵn vào một dự án, không cần `withProject`. Dùng cho seed, script, test. */
export function projectDbFrom<T extends PrismaClient>(client: T, projectId: string): T {
  if (!projectId) throw new Error("projectDbFrom() cần một projectId không rỗng.");
  return scopeToProject(client, () => projectId);
}

/* ---------------------------------------------------------------------------
 * CHỐT NÀY KHÔNG CHẶN ĐƯỢC GÌ — đọc trước khi tin nó.
 *
 * 1. `$queryRaw`, `$executeRaw`, `$queryRawUnsafe`: là thao tác của client,
 *    không phải của model, nên không đi qua extension. Hiện cây mã không dùng
 *    chỗ nào; dùng thì phải tự viết `WHERE projectId = ?`.
 *
 * 2. Ghi lồng nhau (`data: { allocations: { create: [...] } }`): extension chỉ
 *    chạm tới mức ngoài cùng. Dòng con sẽ THIẾU `projectId` và Prisma báo lỗi
 *    thiếu cột — ồn ào, nhưng là ồn ào lúc chạy chứ không phải lúc biên dịch.
 *
 * 3. Đọc lồng nhau (`include` / `select` theo quan hệ): không lọc. An toàn
 *    chừng nào khoá ngoại không trỏ chéo dự án — mà điều đó CHƯA có gì bảo đảm:
 *    `Expense.itemId` vẫn trỏ được sang `Item` của dự án khác. Chốt chống chéo
 *    phải là khoá ngoại ghép `(projectId, id)`, việc của đợt sau.
 *
 * 4. Tham số `projectId` người dùng gửi lên: chốt này lọc theo dự án ĐANG MỞ,
 *    nó không biết dự án đang mở có đúng là dự án người dùng được phép mở hay
 *    không. Kiểm `Membership` là việc của tầng Server Action.
 *
 * 5. Tra `ShareLink` theo `token` — và `Invite` theo `tokenHash` — vẫn phải đi
 *    bằng `unscopedPrisma`: tra token LÀ cách tìm ra dự án, nên lọc theo dự án
 *    ở đó là con gà và quả trứng. Mọi lời gọi như thế đều viết rõ
 *    `unscopedPrisma` tại chỗ, kèm một dòng nói ai được phép và kiểm ở đâu,
 *    thay cho ngoại lệ mù chạy ngầm trong lớp bọc như đợt trước. Danh sách đầy
 *    đủ các lối đi vòng ấy nằm ở đầu `lib/projects.ts`.
 *
 * 6. Client KHÔNG bọc: `unscopedPrisma` trong `lib/db.ts` vẫn thấy mọi dự án.
 *    Nó tồn tại cho seed và sao lưu. Import nó trong `app/` là tự mở cửa.
 *
 * 7. `PrismaPromise` lười: cất một câu truy vấn chưa `await` rồi `await` nó ở
 *    ngoài `withProject` thì ngữ cảnh đã đóng và nó ném "thiếu ngữ cảnh". Ồn
 *    ào, không âm thầm — nhưng vẫn là một cái bẫy phải biết.
 * ------------------------------------------------------------------------- */

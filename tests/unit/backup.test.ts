import { describe, expect, it } from "vitest";
import {
  BACKUP_VERSION,
  backupToJson,
  exportBackup,
  restoreBackup,
} from "@/lib/backup-core";

/**
 * Mục 7 — sao lưu hằng ngày.
 * Phần dễ hỏng nhất là BigInt và Date: JSON không có hai kiểu này, nên phải mã
 * hoá rồi giải mã lại cho đúng. Test dùng một "database" giả để khỏi cần
 * database thật.
 */

const TABLES = [
  "project",
  "categoryGroup",
  "item",
  "vendor",
  "contract",
  "milestone",
  "variation",
  "planLine",
  "expense",
  "expenseAllocation",
  "attachment",
  "auditLog",
  "keywordRule",
  "shareLink",
];

type Row = Record<string, unknown>;

function fakeDb(seed: Record<string, Row[]> = {}) {
  const store = new Map<string, Row[]>();
  for (const t of TABLES) store.set(t, [...(seed[t] ?? [])]);

  const model = (name: string) => ({
    findMany: () => Promise.resolve(store.get(name) ?? []),
    deleteMany: () => {
      store.set(name, []);
      return Promise.resolve({ count: 0 });
    },
    create: ({ data }: { data: Row }) => {
      store.get(name)!.push(data);
      return Promise.resolve(data);
    },
  });

  const db: Record<string, unknown> = {
    $transaction: (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  for (const t of TABLES) db[t] = model(t);
  return { db: db as never, store };
}

const sample = {
  project: [
    {
      id: "p1",
      name: "Nhà 3 tầng – 4 PN – 4 WC",
      budget: 2_500_000_000n,
      contingencyPct: 5,
      createdAt: new Date("2026-10-01T00:00:00.000Z"),
    },
  ],
  expense: [
    { id: "e1", amount: 13_740_000n, description: "Sơn chống thấm", date: new Date("2026-12-01") },
    { id: "e2", amount: null, description: "Nêm + ke ốp gạch", date: null },
    { id: "e3", amount: -20_000_000n, description: "Thu hồi từ thầu gỗ", date: null },
  ],
};

describe("sao lưu", () => {
  it("ghi đủ mọi bảng và gắn phiên bản", async () => {
    const { db } = fakeDb(sample);
    const backup = await exportBackup(db);
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(Object.keys(backup.rows).sort()).toEqual([...TABLES].sort());
    expect(backup.rows.expense).toHaveLength(3);
  });

  it("qua JSON vẫn giữ nguyên BigInt, Date, null và số âm", async () => {
    const { db } = fakeDb(sample);
    const json = backupToJson(await exportBackup(db));

    const target = fakeDb();
    await restoreBackup(JSON.parse(json), target.db);

    const project = target.store.get("project")![0]!;
    expect(project.budget).toBe(2_500_000_000n);
    expect(project.createdAt).toBeInstanceOf(Date);
    expect((project.createdAt as Date).toISOString()).toBe("2026-10-01T00:00:00.000Z");

    const expenses = target.store.get("expense")!;
    expect(expenses[0]!.amount).toBe(13_740_000n);
    // "chưa có giá" phải về đúng null, không được thành 0.
    expect(expenses[1]!.amount).toBeNull();
    expect(expenses[2]!.amount).toBe(-20_000_000n);
  });

  it("khôi phục xoá sạch dữ liệu cũ, không trộn vào", async () => {
    const { db } = fakeDb(sample);
    const json = backupToJson(await exportBackup(db));

    const target = fakeDb({ expense: [{ id: "cu", amount: 1n, description: "Dữ liệu cũ" }] });
    const report = await restoreBackup(JSON.parse(json), target.db);

    const ids = target.store.get("expense")!.map((e) => e.id);
    expect(ids).toEqual(["e1", "e2", "e3"]);
    expect(report.total).toBe(4);
  });

  it("từ chối file sai định dạng hoặc sai phiên bản", async () => {
    const { db } = fakeDb();
    await expect(restoreBackup({ nothing: true }, db)).rejects.toThrow("không đúng định dạng");
    await expect(restoreBackup({ version: 99, rows: {} }, db)).rejects.toThrow("phiên bản");
  });
});

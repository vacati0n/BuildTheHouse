"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { STATUS_FILTER_LABEL, type ExpenseStatusFilter } from "@/lib/filters";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import type { ItemRef, VendorRef } from "@/lib/dto";

export function ExpenseFilters({
  groups,
  vendors,
  items,
}: {
  groups: { id: string; code: string; name: string }[];
  vendors: VendorRef[];
  items: ItemRef[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [more, setMore] = useState(
    Boolean(params.get("from") || params.get("to") || params.get("min") || params.get("max")),
  );

  function set(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    startTransition(() => router.replace(`/expenses?${next.toString()}`, { scroll: false }));
  }

  const active = [...params.keys()].length > 0;

  return (
    <div className="card mb-4 p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          defaultValue={params.get("q") ?? ""}
          placeholder="Tìm diễn giải, ghi chú…"
          aria-label="Tìm kiếm"
          onChange={(e) => set("q", e.target.value)}
        />
        <Select
          defaultValue={params.get("status") ?? "ALL"}
          aria-label="Trạng thái"
          onChange={(e) => set("status", e.target.value === "ALL" ? "" : e.target.value)}
        >
          {(Object.keys(STATUS_FILTER_LABEL) as ExpenseStatusFilter[]).map((k) => (
            <option key={k} value={k}>
              {STATUS_FILTER_LABEL[k]}
            </option>
          ))}
        </Select>
        <Select
          defaultValue={params.get("groupId") ?? ""}
          aria-label="Nhóm hạng mục"
          onChange={(e) => set("groupId", e.target.value)}
        >
          <option value="">Mọi nhóm</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.code}. {g.name}
            </option>
          ))}
        </Select>
        <Select
          defaultValue={params.get("vendorId") ?? ""}
          aria-label="Nhà cung cấp"
          onChange={(e) => set("vendorId", e.target.value)}
        >
          <option value="">Mọi nhà cung cấp</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </Select>
      </div>

      {more ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select
            defaultValue={params.get("itemId") ?? ""}
            aria-label="Hạng mục"
            onChange={(e) => set("itemId", e.target.value)}
            className="lg:col-span-2"
          >
            <option value="">Mọi hạng mục</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.code} {i.name}
              </option>
            ))}
          </Select>
          <Input
            type="date"
            defaultValue={params.get("from") ?? ""}
            aria-label="Từ ngày"
            onChange={(e) => set("from", e.target.value)}
          />
          <Input
            type="date"
            defaultValue={params.get("to") ?? ""}
            aria-label="Đến ngày"
            onChange={(e) => set("to", e.target.value)}
          />
          <div className="flex gap-2">
            <Input
              inputMode="numeric"
              placeholder="Từ ₫"
              aria-label="Số tiền từ"
              defaultValue={params.get("min") ?? ""}
              onChange={(e) => set("min", e.target.value)}
              className="num"
            />
            <Input
              inputMode="numeric"
              placeholder="Đến ₫"
              aria-label="Số tiền đến"
              defaultValue={params.get("max") ?? ""}
              onChange={(e) => set("max", e.target.value)}
              className="num"
            />
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => setMore((v) => !v)}>
          {more ? "Ẩn bớt bộ lọc" : "Thêm bộ lọc"}
        </Button>
        {active ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => startTransition(() => router.replace("/expenses", { scroll: false }))}
          >
            Xoá bộ lọc
          </Button>
        ) : null}
      </div>
    </div>
  );
}

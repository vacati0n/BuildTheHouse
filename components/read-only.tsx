"use client";

import { createContext, useContext, type ReactNode } from "react";

const ReadOnlyContext = createContext(false);

export function ReadOnlyProvider({ value, children }: { value: boolean; children: ReactNode }) {
  return <ReadOnlyContext.Provider value={value}>{children}</ReadOnlyContext.Provider>;
}

/** true khi đang xem qua link chia sẻ — ẩn mọi nút sửa. */
export function useReadOnly(): boolean {
  return useContext(ReadOnlyContext);
}

/** Chỉ hiện nội dung khi người dùng là chủ sở hữu. */
export function OwnerOnly({ children }: { children: ReactNode }) {
  return useReadOnly() ? null : <>{children}</>;
}

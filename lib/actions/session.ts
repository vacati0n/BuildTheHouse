"use server";

import { redirect } from "next/navigation";
import { endSession } from "@/lib/auth";

/** Xoá cookie phiên rồi về trang đăng nhập. */
export async function logoutAction(): Promise<void> {
  await endSession();
  redirect("/login");
}

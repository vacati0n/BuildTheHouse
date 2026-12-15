"use server";

import { redirect } from "next/navigation";
import { endSession, getSession } from "@/lib/auth";
import { buildLogoutUrl, oidcEnabled } from "@/lib/oidc";
import { sessionIdToken } from "@/lib/oidc-session";

/**
 * Đăng xuất.
 *
 * Với phiên Keycloak thì thoát cả ở Keycloak, không chỉ ở app: bỏ mỗi cookie
 * bên này thì bấm "Đăng nhập" lại là vào thẳng, vì phiên trình duyệt ở
 * Keycloak vẫn còn — trông như nút đăng xuất không hoạt động.
 */
export async function logoutAction(): Promise<void> {
  const session = await getSession();
  const idToken = session?.sid && oidcEnabled() ? await sessionIdToken(session.sid) : null;

  await endSession();

  if (idToken) redirect(buildLogoutUrl(idToken));
  redirect("/login");
}

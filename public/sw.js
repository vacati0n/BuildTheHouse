/*
 * Service worker tối giản (mục 6.9 — PWA).
 *
 * Nguyên tắc: KHÔNG BAO GIỜ trả dữ liệu cũ cho trang hay API.
 * Mục 7 nói "đúng số là ưu tiên số 1", mà một con số sai nằm trong cache còn
 * nguy hiểm hơn là không mở được trang. Vì vậy chỉ cache tài nguyên tĩnh
 * (font, ảnh, bundle có vân tay), còn mọi điều hướng đều đi thẳng ra mạng;
 * khi mất mạng thì hiện trang báo offline chứ không hiện số cũ.
 */

const STATIC = "qlxn-static-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Điều hướng: luôn hỏi mạng. Mất mạng thì báo offline, không trả trang cũ.
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // API và dữ liệu: không bao giờ cache.
  if (url.pathname.startsWith("/api/")) return;

  // Tài nguyên tĩnh có vân tay: lấy cache trước cho nhanh.
  if (url.pathname.startsWith("/_next/static/") || /\.(svg|png|ico|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              void caches.open(STATIC).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

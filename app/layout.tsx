import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, IBM_Plex_Mono } from "next/font/google";
import { THEME_SCRIPT } from "@/components/nav/theme-toggle";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

/** Chữ: dựng dấu tiếng Việt đầy đủ, giữ nguyên lựa chọn cũ. */
const beVietnam = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
  display: "swap",
});

/**
 * Số: Be Vietnam Pro không có bộ chữ số đều bề ngang (thiếu feature
 * `tnum`), nên cột tiền của nó không bao giờ thẳng hàng — chữ số 1 hẹp
 * hơn chữ số 0 gần một nửa. Plex Mono đều bề ngang theo bản chất và có
 * bộ Vietnamese đủ dấu lẫn ký hiệu ₫, nên "2,24 tỷ ₫" không rơi font.
 */
const plexMono = IBM_Plex_Mono({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Quản lý chi phí xây nhà",
  description: "Theo dõi chi phí, công nợ, hợp đồng và kế hoạch mua khi xây nhà.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Xây nhà", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2F2EF" },
    { media: "(prefers-color-scheme: dark)", color: "#101214" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="vi"
      className={`${beVietnam.variable} ${plexMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}

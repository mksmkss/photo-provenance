import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "写真の署名ツール — 撮影後に改変されていないことを確かめる",
  description: "公開鍵署名を、画像の見えないノイズに埋め込む。色調補正は許し、部分的な改変は位置まで検出する。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}

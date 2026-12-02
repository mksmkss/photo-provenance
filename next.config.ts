import type { NextConfig } from "next";

// GitHub Pages(https://<user>.github.io/<repo>/)で配信するための静的書き出し設定。
// CI では NEXT_PUBLIC_BASE_PATH=/<repo> を渡す。ローカルでは空。
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const config: NextConfig = {
  output: "export",
  basePath,
  assetPrefix: basePath || undefined,
  images: { unoptimized: true },
  trailingSlash: true,
};

export default config;

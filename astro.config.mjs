// @ts-check
import { defineConfig } from 'astro/config';

// Cloudflare Pages 静态部署：构建产物在 dist/，构建命令 npm run build。
// 设置 SITE_URL（例如 https://example.pages.dev）后，才会输出 canonical 与 og:image 的绝对地址。
const site = process.env.SITE_URL?.trim();

export default defineConfig({
  output: 'static',
  ...(site ? { site } : {}),
  prefetch: true,
});

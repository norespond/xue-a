# 雪华的小廟（Astro 版）

私人收藏站，收藏内容以 GalGame 为主，也收录其他来源的 CG 与音乐，因此大部分条目按游戏分类。Astro 5 + TypeScript 纯静态输出（部署在 Cloudflare Pages），构建时直接读取 `game` 目录（`game.json` / `cg/cg.json` / `bgm/bgm.json`）生成页面，不需要 WordPress、数据库或运行时服务端。

## 功能

- **首页**：介绍页，Banner 首屏（深浅色主题各一张背景图）、站点简介，并提供进入收藏目录、图集、音乐收藏的入口。全站不显示数量统计。
- **收藏目录**（`/collections/`）：全部收藏卡片（不含 `000`），按编号倒序。
- **图集**（`/gallery/`）：展示 `000` 中未归入具体游戏的 CG，支持灯箱预览。
- **音乐收藏**（`/music/`）：展示 `000` 中未归入具体游戏的曲目，可配合全局播放器连续收听。
- **收藏详情**：封面与简介（长简介可展开）、CG 图集（灯箱，支持方向键、左右滑动、预加载相邻图）、音乐列表（专辑封面、曲目来源、缺失/待补充标注、播放全部）。
- **全局音乐播放器**：固定在右下角，切换页面时**不中断播放**（View Transitions + `transition:persist`），进度、音量面板状态与当前曲目存入 `localStorage`，刷新后可从上次位置继续。
- **氛围效果**：飘雪（Canvas，可开关，尊重 `prefers-reduced-motion`）、深色 / 浅色主题（默认深色，首屏前恢复避免闪烁）。
- **纯静态**：所有页面在构建时预渲染为 HTML，媒体统一走远程 https 地址，运行时不读本地文件。

## 本地开发

- Node.js 20.19+（Astro 5 要求）
- 收藏数据已复制到项目内的 `game/`，无需额外配置；如需指向别处，复制 `.env.example` 为 `.env` 并设置 `GAME_DATA_DIR`

```sh
npm install
npm run dev      # http://localhost:4321
npm run build    # 生成静态站点到 dist/
npm run preview  # 本地预览构建结果
```

## 部署（Cloudflare Pages）

纯静态托管，Pages 的构建配置：

| 项目 | 值 |
|---|---|
| Framework preset | Astro |
| Build command | `npm run build` |
| Build output directory | `dist` |
| 环境变量（可选） | `SITE_URL`：站点最终域名，用于 canonical 与 `og:image` |

未设置 `SITE_URL` 时不会输出 canonical 与 `og:image`，其余页面不受影响。

也可以本地直传：

```sh
npm run build
npx wrangler pages deploy dist --project-name=<项目名>
```

## 目录结构

```text
src/
├── components/        Header、Footer、Player、GameCard、Gallery、TrackList
├── layouts/Base.astro 主题、View Transitions、全局组件挂载
├── lib/game-data.ts   构建时读取并规范化收藏数据（含 mtime 缓存）
├── pages/
│   ├── index.astro            首页（介绍与入口）
│   ├── collections/index.astro 收藏目录
│   ├── gallery/index.astro    图集（展示 000 的 CG）
│   ├── music/index.astro      音乐收藏（展示 000 的曲目）
│   ├── game/[id].astro        收藏详情（getStaticPaths 逐条预渲染）
│   └── 404.astro
├── scripts/           player / effects / gallery 客户端逻辑
└── styles/global.css  设计令牌与通用样式
public/
├── favicon/           站点图标与 manifest
└── images/            logo、深浅色 Banner（WebP）、分享图
assets/images/         横幅原图 banner-night.png / banner-day.png（不参与部署）
game/                  收藏数据（game.json / cg / bgm）
```

Banner 按主题切换：深色用 `public/images/banner-night.webp`，浅色用 `public/images/banner-day.webp`（由 `assets/images` 里的原图压缩而来）。替换背景时替换这两张 WebP 即可，`src/pages/index.astro` 中的 `--hero-image` 是唯一引用点。

## 数据约定

```text
game/{id}/
├── game.json      { id, kind?, title, summary?, cover? }
├── cg/cg.json     { images: [https URL] }
├── bgm/bgm.json   { cover?, albums?, tracks: [{ name, src, cover?, source?, album? }] }
└── cover.json     可选：{ cover?, albums?: [{ directory, cover }] }
```

- 媒体地址必须使用 `https` 远程链接；非 https 或无法解析的地址会被丢弃（封面留空、曲目按待补充处理），静态站点不读本地媒体。
- 音乐 `src` 统一为 `https://www.xuehua-media.cc.cd/` + URL 编码后的文件名（不含目录）。普通游戏的曲目未写 `source` / `album` 时，页面默认显示游戏标题；`000` 的新增曲目由生成器按专辑子目录写入 `album`。
- `src` 为空的曲目显示为「待补充」并禁用播放。
- 没有 `game.json` 的目录（如 `game/scripts`、未归档的 `036`）会被自动忽略；解析失败的 JSON 会在构建时输出警告而不是让构建崩溃。

# 雪华的小廟（Astro 版）

私人收藏站，收藏内容以 GalGame 为主，也收录其他来源的 CG 与音乐，因此大部分条目按游戏分类。Astro 5 + TypeScript + Node standalone 服务端渲染，数据直接读取现有的 `game` 目录（`game.json` / `cg/cg.json` / `bgm/bgm.json`），不需要 WordPress、数据库或静态生成。

## 功能

- **首页**：介绍页，Banner 首屏（深浅色主题各一张背景图）、站点简介，并提供进入收藏目录、图集、音乐收藏的入口。全站不显示数量统计。
- **收藏目录**（`/collections/`）：全部收藏卡片（不含 `000`），按编号倒序。
- **图集**（`/gallery/`）：展示 `000` 中未归入具体游戏的 CG，支持灯箱预览。
- **音乐收藏**（`/music/`）：展示 `000` 中未归入具体游戏的曲目，可配合全局播放器连续收听。
- **收藏详情**：封面与简介（长简介可展开）、CG 图集（灯箱，支持方向键、左右滑动、预加载相邻图）、音乐列表（专辑封面、曲目来源、缺失/待补充标注、播放全部）。
- **全局音乐播放器**：固定在右下角，切换页面时**不中断播放**（View Transitions + `transition:persist`），进度、音量面板状态与当前曲目存入 `localStorage`，刷新后可从上次位置继续。
- **Live2D 看板**：暂时下线（`src/config.ts` 中 `features.live2d = false`）。代码与模型保留在 `src/components/Live2D.astro`、`src/scripts/live2d.ts`、`public/live2d`，重做时把开关改为 `true` 并重新构建即可。
- **氛围效果**：飘雪（Canvas，可开关，尊重 `prefers-reduced-motion`）、深色 / 浅色主题（默认深色，首屏前恢复避免闪烁）。
- **媒体代理**：`/media/<收藏 ID>/<相对路径>` 从 `game` 目录读取本地图片/音频，支持 `Range` 请求（音频可拖动进度）与 ETag 缓存。

## 环境

- Node.js 20.19+（Astro 5 要求）
- 收藏数据已复制到项目内的 `game/`，无需额外配置；如需指向别处，复制 `.env.example` 为 `.env` 并设置 `GAME_DATA_DIR`

```sh
npm install
npm run dev      # http://localhost:4321
npm run build
npm start        # node ./dist/server/entry.mjs，默认 4321 端口，可用 PORT / HOST 覆盖
```

生产模式请从项目根目录启动，否则需要显式设置 `GAME_DATA_DIR`。

## 目录结构

```text
src/
├── components/        Header、Footer、Player、Live2D、GameCard、Gallery、TrackList
├── config.ts          功能开关（Live2D 等）
├── layouts/Base.astro 主题、View Transitions、全局组件挂载
├── lib/game-data.ts   读取并规范化收藏数据（含 mtime 缓存）
├── pages/
│   ├── index.astro            首页（介绍与入口）
│   ├── collections/index.astro 收藏目录
│   ├── gallery/index.astro    图集（展示 000 的 CG）
│   ├── music/index.astro      音乐收藏（展示 000 的曲目）
│   ├── game/[id].astro        收藏详情
│   ├── media/[...path].ts     本地媒体代理（Range / ETag）
│   └── 404.astro
├── scripts/           player / live2d / effects / gallery 客户端逻辑
└── styles/global.css  设计令牌与通用样式
public/
├── images/            logo、深浅色 Banner（WebP）、分享图
└── live2d/            Live2D 模型（暂时未启用）
assets/images/         横幅原图 banner-night.png / banner-day.png（不参与部署）
game/                  收藏数据（game.json / cg / bgm）
```

Banner 按主题切换：深色用 `public/images/banner-night.webp`，浅色用 `public/images/banner-day.webp`（由 `assets/images` 里的原图压缩而来）。替换背景时替换这两张 WebP 即可，`src/pages/index.astro` 中的 `--hero-image` 是唯一引用点。

## 数据约定

```text
game/{id}/
├── game.json      { id, kind?, title, summary?, cover? }
├── cg/cg.json     { images: [URL 或相对路径] }
├── bgm/bgm.json   { cover?, albums?, tracks: [{ name, src, cover?, source?, album? }] }
└── cover.json     可选：{ cover?, albums?: [{ directory, cover }] }
```

- 媒体地址支持 `http(s)` 外链，也支持相对路径（如 `cg/01.jpg`、`/game/000/bgm/专辑/01.mp3`），本地媒体统一通过 `/media/...` 输出；当前收藏数据统一使用远程地址。
- 音乐 `src` 统一为 `https://www.xuehua-media.cc.cd/` + URL 编码后的文件名（不含目录）。普通游戏的曲目未写 `source` / `album` 时，页面默认显示游戏标题；`000` 的新增曲目由生成器按专辑子目录写入 `album`。
- `src` 为空的曲目显示为「待补充」，本地文件不存在的曲目显示为「文件缺失」并禁用播放。
- 没有 `game.json` 的目录（如 `game/scripts`、未归档的 `035` / `036`）会被自动忽略；解析失败的 JSON 会在服务端输出警告而不是让页面崩溃。

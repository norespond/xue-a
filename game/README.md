# 收藏内容目录说明

每个收藏条目使用独立目录和 JSON 文件。普通游戏使用游戏 ID 作为目录名，例如 `002`；`000` 是个人收藏集，用来收纳来源不明、非游戏来源或暂时未归档的 CG 与音乐。

在 WordPress 文章中使用短代码加载详情：

```text
[game id="000"]
[game id="002"]
```

## 目录结构

```text
game/{id}/
├── game.json
├── cg/cg.json
└── bgm/bgm.json
```

## `game.json`

```json
{
  "id": "000",
  "kind": "collection",
  "title": "个人收藏",
  "summary": "来源不明或尚未归档的收藏。",
  "cover": "https://example.com/cover.jpg"
}
```

- `id`：目录对应的 ID。
- `kind`：`collection` 表示个人收藏集。普通游戏可省略，页面会按游戏详情显示。
- `title`、`summary`、`cover`：详情页使用的标题、简介和封面；封面可省略。

## `cg/cg.json`

```json
{
  "images": [
    "https://example.com/image.jpg"
  ]
}
```

`images` 是 CG 图片 URL 数组。

## `bgm/bgm.json`

```json
{
  "cover": "https://example.com/album-cover.jpg",
  "tracks": [
    {
      "name": "曲目名称",
      "src": "https://example.com/track.mp3",
      "cover": "https://example.com/track-cover.jpg",
      "source": "作品或专辑名称"
    }
  ]
}
```

- `tracks`：音乐条目数组；`src` 是音频地址，`name`、`cover` 和 `source` 可选。尚未上传的曲目可暂时将 `src` 设为空字符串。
- `cover`：曲目未单独指定封面时使用的默认封面。
- `source`：可选的作品、专辑或其他来源说明；也可以用 `album` 表示专辑名。未知来源请省略，页面会标注“来源未注明”，不会猜测归属。
- URL 使用 `http` 或 `https`。数据按 JSON 保存，不需要为每个媒体文件建立 WordPress 附件。

`tracks` 中的 `src` 暂时留空时，该曲目会保留在 JSON 中但不会进入播放列表；页面会提示待补充的曲目数。`albums` 可选，用于将本地专辑目录映射到专辑封面：

```json
{
  "albums": [
    {
      "directory": "专辑目录名",
      "cover": "https://example.com/album-cover.jpg"
    }
  ]
}
```

`game/000/cover.json` 保存默认封面及专辑目录到封面 URL 的映射；封面 URL 可包含图片文件名后的哈希标识。

对于 `000` 以外的游戏目录，可将 BGM 默认封面写在同级 `bgm/cover.json` 中：

```json
{
  "cover": "https://example.com/album-cover.jpg"
}
```

生成器会将该链接写入 `bgm.json` 的顶层 `cover` 字段；`000` 不使用此规则。

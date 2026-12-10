# BGM 与简介脚本

## 生成 BGM JSON

`generate_bgm_json.py` 会递归扫描 `game/<id>/bgm/` 中的音频文件，生成或更新该目录下的 `bgm.json`。

只扫描 `.mp3` 文件。Worker 固定从 R2 的 `music/<文件名>` 读取对象，因此上传到 R2 时，键名应为 `music/曲目文件名.mp3`；不要把本地专辑子目录加入对象键。

曲目链接统一使用以下前缀，并对文件名进行 URL 编码：

```text
https://www.xuehua-media.cc.cd/
```

对于普通游戏目录，脚本会保留已有曲目字段以及 `cover` 等顶层字段；匹配到的曲目会更新，新音频文件会追加。

新追加的普通游戏曲目只写入 `name`、`src`（以及匹配到的 `cover`），不会写入 `album`。页面在曲目没有 `source` / `album` 时默认显示该游戏的标题；如果 JSON 中已手动写明 `album` 或 `source`，则优先显示它们。需要为普通游戏曲目指定专辑时，可预先在 `bgm.json` 中写入同名曲目的 `album` 字段，生成器更新时会保留。

### 多专辑封面

将每张专辑的音频放在单独的子目录中，并在 `bgm.json` 中添加 `albums` 数组，将子目录名映射到封面：

```json
{
  "albums": [
    {
      "directory": "CDImage (split) (cover)",
      "cover": "https://example.com/album-cover.jpg"
    }
  ],
  "tracks": []
}
```

### `000` 收藏集

`game/000/cover.json` 中的 `albums` 数组用于将专辑子目录映射到封面。对于 `000` 中子目录里的曲目（包括新增曲目），生成器会把直接子目录名写入曲目的 `album` 字段；如果该目录配置了封面，也会将封面写入曲目。`album` 字段只会由 `000` 的生成过程设置，不会添加到其他游戏目录的曲目中。

```json
{
  "cover": "https://example.com/default-cover.jpg",
  "albums": [
    {
      "directory": "专辑目录名",
      "cover": "https://example.com/album-cover.jpg"
    }
  ]
}
```

如果 `000` 曲目没有专辑封面且其 `cover` 缺失或为空，则使用以下默认封面；已有的非空封面会保留：

```text
https://norespond.github.io/picx-images-hosting/cover/EV074.4n82bulpg6.jpg
```

### 普通游戏默认封面

除 `000` 外，游戏目录可以在 `bgm/cover.json` 中设置默认封面：

```json
{
  "cover": "https://example.com/album-cover.jpg"
}
```

生成器会将此链接复制到 `bgm.json` 的顶层 `cover` 字段。`000` 不读取 `bgm/cover.json`。

生成的曲目链接只包含固定前缀 `https://www.xuehua-media.cc.cd/` 和 URL 编码后的文件名。音频文件的本地子目录仅用于选择专辑封面和设置 `000` 的 `album` 字段，不会加入远程链接。由于远程键只使用文件名，递归扫描中若出现同名曲目（大小写不敏感），脚本会报错并停止，避免多个本地曲目覆盖到同一个 R2 对象；包含 `..` 的文件名也会被拒绝，以符合 Worker 的路径校验。

### 运行命令

默认只预览，不会修改文件：

```powershell
python game\scripts\generate_bgm_json.py --game 000
```

确认预览无误后，添加 `--write` 写入：

```powershell
python game\scripts\generate_bgm_json.py --game 000 --write
```

## 格式化简介

`format_summary.py` 会将 `game/<id>/game.json` 的 `summary` 字段中用 `+` 分隔的段落转换为真实换行。

先预览游戏 `024` 的格式化结果：

```powershell
python game\scripts\format_summary.py --game 024
```

确认后写入：

```powershell
python game\scripts\format_summary.py --game 024 --write
```

# Caelumora

> Original game by **vhschmidt** (Victor Hugo Schmidt)
> Official page: https://vhschmidt.itch.io/justanotheridle
> Version: **v2.34.0** — *Where magic crystallizes from the sky*
> Platforms: HTML5 (itch.io / CrazyGames), planned paid desktop version on Steam

## About the Game

Caelumora is a feature-rich single-player incremental idle RPG where magic crystallizes from the sky. Master 13 skills, craft and socket magical gems, build reputation across 5 factions, choose your race and class, and explore 7 areas with dynamic territory control. Save data stays on your device; there are no accounts and no servers of our own.

All fonts, icons, audio, and other assets ship inside the game. Music by Composiia, Guilherme Bernardes and other credited artists; sound effects from Freesound / Zapsplat under their respective licenses. See the in-game **Credits** screen and the developer's Privacy Policy / EULA / Third-Party Notices on itch.io for full attribution and licensing terms.

---

# 苍穹晶境 简体中文汉化

> 原版名称：`Caelumora`（已定中文译名：**苍穹晶境**，取 Caelum「天空」+ mora「停留之地」，呼应副标题「魔法自天穹结晶之处」）
>
> 本段是汉化增补说明。上方原作者信息、玩法介绍、署名与许可一律原样保留，不做删改。

## 汉化概览

- 汉化依据：上游 itch.io 页面 `https://vhschmidt.itch.io/justanotheridle`，线上运行版 `https://html-classic.itch.zone/html/16809002-2865879/index.html?v=1798146807`，版本 **v2.34.0**（2026-12-24 更新；无公开源码仓库，全量静态镜像见 `backup/original/`）
- 采用路线：**B 构建期产物补丁 + AST 精确双语选择器**（原版无 i18n 语言系统，文本硬编码于 Vite/React 分包）
- 中文版入口 / 构建产物：`dist/index.html`
- **在线试玩（GitHub Pages）**：https://linlei0102.github.io/caelumora-zh/ （由 `.github/workflows/deploy-pages.yml` 在推送 `main` 时自动部署 `dist/`）
- 原版备份：`backup/original/`（607 个文件，约 98 MB），MD5 清单见 `backup/baseline/original_md5.txt`
- 术语表：`docs/术语表.md`；方案：`docs/汉化方案.md`；验收报告：`docs/验收报告.md`

## 目录结构

| 路径 | 说明 |
|---|---|
| `dist/` | 汉化版可玩产物（GitHub Pages 直接发布此目录，含 `.nojekyll`） |
| `backup/original/` | 原版全量静态镜像（607 文件），构建源与 A/B 回归基线 |
| `backup/baseline/` | MD5 基线、原版/汉化对照截图 |
| `translations/` | 主词典 `zh_merged.json`、47 个分片 `parts/` 与增补词典 |
| `tools/` | 抓取、AST 提取、构建、回归与审计脚本（`node_modules/` 与 `edge-profile/` 已 gitignore） |
| `docs/` | 术语表、汉化方案、验收报告 |
| `save/` | 残局存档与导入页 |
| `.github/workflows/` | GitHub Pages 自动部署工作流 |

## 运行与构建

```bash
# 1. 启动本地静态服务器（不要直接双击 dist/index.html，ES module 需要 HTTP 源）
cd dist
python -m http.server 8766 --bind 127.0.0.1
# 浏览器打开 http://127.0.0.1:8766/

# 2. 从原版镜像重建汉化版（需 Node.js 22+）
cd ..
cd tools && npm install && cd ..        # 安装 acorn / lz-string（首次或清理 node_modules 后）
node tools/extract.mjs                  # AST 提取展示文本
python tools/merge_parts.py             # 合并译文分片
python tools/check_placeholders.py      # 占位符与 emoji 校验
node tools/build_zh.mjs                 # 生成 dist/
node tools/ab_regression.mjs            # A/B 回归（还原后与原版逐字一致）
```

全量资源重新抓取（需 Python 3 + 本地代理，见 `tools/mirror.py` 的 `PROXY` 配置）：

```bash
python tools/mirror.py && python tools/mirror_dynamic.py && python tools/append_batches.py
```

`mirror_dynamic.py` 专门补抓运行时拼接路径的资源（`icons/gi/*.svg`、`sounds/**/*.mp3`）；`tools/audit_all_paths.py` 可反查源码引用的所有路径是否齐全，`tools/audit_assets.mjs` 用 CDP 监听实际请求与 DOM 破图。

## 本地预览（重要）

推荐用项目自带的 `tools/serve_zh.py` 启动：

```bash
python tools/serve_zh.py dist 8766
```

Python 3.13 的 `http.server` 对 `.svg` 返回非标准 MIME `image/svg`，Chromium 会拒绝渲染，导致侧边栏/图标全部破图。`serve_zh.py` 会正确返回 `image/svg+xml` 并发送 `Cache-Control: no-store`；`build_zh.mjs` 每次构建会按资产内容哈希自动更新入口 `?v=<hash>`，普通刷新即可加载最新包。即使部署到 MIME 配置错误的服务器，`i18n-runtime.js` 也已内置 SVG 兜底：同时覆盖 `<img src="...svg">` **与行动舞台里的内联 SVG `<image href="...svg">`**（如伐木斧头），用 `MutationObserver` 监听动态节点并 `fetch` 原文转为 `data:image/svg+xml`。在 `image/svg` 对照服务下实测斧头与全部图标 0 破图（截图 `backup/baseline/zh_stage_fixed.png`）。

## 语言切换

打开游戏 → **设置面板 → 常规 → 语言**：`简体中文` / `English`。默认中文；遇到存疑条目可切回英文逐字对照原文。切换会重载页面，不改动存档键与存档内容。

## 残局存档（验收用）

- 存档：`save/endgame-v2.34.0.json`（游戏原生 lz-string UTF16 压缩格式）
- 导入页：`save/import.html`（内联存档，支持导入 / 恢复原档 / 复制存档码 / 下载存档文件）
- 用法：打开导入页 → 点击「导入残局存档」→ 自动打开游戏；或下载存档文件后在游戏「设置 → 存档 → 📁 导入存档文件」中选择。导入前会先把当前存档备份到 `idle-game-save.player-backup`，可一键恢复，不覆盖其它存档位。
- 内容：13 项技能 99 级、7 个区域全解锁、1000 转生点、10 亿金币、助手解锁、教程完成，便于直接查看后期界面翻译。

## 存档导出

原版已在「设置 → 存档」提供 `💾 Export Save File` 与 `📁 Import Save File`（`.json/.sav` 文件导出导入），因此**未做额外增强**。

## 跟版

1. 重跑 `python tools/mirror.py` 与 `python tools/mirror_dynamic.py` 更新 `backup/original/`，用 `python tools/audit_all_paths.py` 确认无缺失路径，记录新 MD5 与版本。
2. 运行 `node tools/extract.mjs` 与 `python tools/append_batches.py` 生成增量批次，按术语表补译新增词条。
3. 运行 `python tools/merge_parts.py`、`python tools/check_placeholders.py`、`node tools/build_zh.mjs`、`node tools/ab_regression.mjs`。
4. 用无头浏览器遍历主界面 / 设置 / 百科 / 后期界面，`node tools/audit_assets.mjs` 审计资源与 DOM 破图，扫描残留英文并更新 `docs/验收报告.md`。

## 已知限制

- 合并词典 **10747 条**译文；A/B 回归 607 个原版文件逐字节 0 差异、45 个 JS 分包解析 0 失败、0 运行时异常。遍历主界面、设置、技能树、百科（5 大页签 + 13 技能子页）、更新日志、任务、商店、角色、金库、编年史、助手、转生、战斗等面板，DOM 英文残留仅刻意保留的葡萄牙语曲名 `A Calma da Taverna` 与罗马数字等级 `III`（含英文专有名词的中文句不计）；254 张 DOM 图片 0 破图、0 个 404。AST 穷举构建产物与 DOM 深度审计结果见 `docs/验收报告.md`。
- 为支持离线运行，构建时移除了入口末尾的 `https://static.itch.io/htmlgame.js` 平台桥接脚本（否则本地副本会被重定向到 `itch.io/embed-hotlink`）；游戏本体逻辑不受影响。
- 第三方作者名、音乐曲名（如 `A Calma da Taverna`）、许可标识（CC BY 4.0 等）按术语表保留原文；玩家自定义角色名原样保留。

## 许可与致谢

- 原作与上游许可：见 itch.io 页面中的 EULA、Privacy Policy 与 Third-Party Notices，以及游戏内 Credits 画面。
- 汉化未新增字体或第三方素材，仅修改展示文本；术语表、译文与构建脚本随本项目提供。

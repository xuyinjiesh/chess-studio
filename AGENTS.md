# AGENTS.md

适用于本仓库。Chess Studio（棋局工坊）是一个用 React、TypeScript 和 Vite 构建的浏览器棋类编辑器，包含本地试玩、人机对弈、静态作品广场和联机房间。

## 开发命令

| 命令 | 用途 |
| --- | --- |
| `npm ci` | 安装锁定的依赖。发布脚本需要 Node.js 22.6+，GitHub Actions 使用 Node.js 22。 |
| `npm run dev` | 启动 Vite 开发服务器，默认端口 5173。 |
| `npm test` | 运行 Vitest 和 Node 作品发布测试。 |
| `npm run build` | 校验作品广场、检查 TypeScript 类型并构建 `dist/`。 |
| `npm run preview` | 预览生产构建，默认端口 4173。 |
| `npm run server` | 启动可选的 WebSocket 中继，默认端口 8787。 |

## 代码入口

- `src/App.tsx` 管理编辑器、草稿和本地作品库。`src/Gallery.tsx`、`src/GalleryPlayer.tsx` 负责作品广场和独立试玩。
- `src/model.ts` 定义并校验项目数据。`src/templates.ts` 提供经典模板，`src/engine.ts` 和 `src/xiangqi.ts` 实现内置规则，`src/sandbox.ts` 和 `src/custom-play.tsx` 处理自定义规则执行和试玩交互。
- `src/Board.tsx` 渲染棋盘。`src/board-geometry.ts` 提供几何和拓扑，`src/game-zones.tsx` 提供手牌、储备和公共区。
- `src/bot*.ts` 实现本地电脑对手，`src/ai.ts` 对接用户配置的创作模型。`src/network.ts` 和 `server/relay.mjs` 处理联机。

## 修改约定

- 项目 JSON 格式为 `version: 1`。新增字段时兼容既有草稿、导入文件和广场作品。项目导出保存设计和初始布局。创作模型的 API Key 仅保留在当前页面内存中。
- 逻辑坐标 `row` / `col` 从左上角以 0 开始，棋盘翻转只改变显示。走子、翻面和升变保留棋子 ID。改动落点、拖放或规则邻接时复用 `board-geometry.ts`，兼顾方格与六边形。
- 自定义规则在无同源权限的 iframe 中通过 Worker 执行，保留网络限制、超时和返回值校验。手牌、储备和技能等对局状态随 `GameState.data` 保存，支持悔棋与重做。修改通用规则交互时，检查编辑器与广场试玩两个入口。
- 广场清单和发布文件位于 `public/gallery/`。更新已发布作品时保留作品 ID、增加发布版本号，并保留旧版文件。用 `npm run gallery:add -- <发布包路径>` 导入 `.qijing-release.json`。内置作品的规则源码位于 `scripts/rules/`，`npm run gallery:featured` 会重写内置作品的 `v1` 快照，仅用于维护这些开发快照。
- 广场走 hash 路由，静态资源路径遵循 Vite 的 `base`。GitHub Pages 工作流按仓库名设置子路径并发布 `dist/`。涉及资源路径或路由时，用 `npm run build -- --base=/chess-studio/` 和 `npm run preview -- --base=/chess-studio/` 验证仓库子路径。

## 验证

- 改动代码或作品时，运行相关测试和 `npm run build`。可用 `npm exec -- vitest run src/engine.test.ts` 定向运行一个测试文件。仅检查作品文件可用 `npm run gallery:check`。
- 浏览器回归脚本在 `scripts/test-*-browser.mjs`，可在启动本地预览后用 `node` 运行相应脚本。脚本需要 Playwright Chromium 或 Microsoft Edge，目标地址和覆盖变量见各脚本开头。涉及棋盘交互或布局时，检查桌面与窄屏、棋盘翻转以及点击和拖放。

## 参考文档

- [开发与部署说明](docs/DEVELOPMENT.md) · [本地 AI 对弈](docs/LOCAL_AI.md) · [静态作品广场](docs/STATIC_GALLERY.md)

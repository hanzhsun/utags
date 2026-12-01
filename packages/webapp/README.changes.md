# 前端本地修改

这份说明只记录相对上游 [utags/utags](https://github.com/utags/utags) `packages/webapp` 的本地改动。官方功能介绍仍见 [README.md](./README.md) 与 [README.zh-CN.md](./README.zh-CN.md)。

这些改动只在本地预览里生效，不会自动更新线上 [utags.link](https://utags.link)。

## 启动

双击仓库根目录的 `start.bat`：缺依赖时会自动安装，然后启动 Vite，并打开 http://127.0.0.1:5173/。

## 视图

- 新增视图模式 **卡片**，排在视图菜单第一项。
- 新打开、还没有保存过视图设置时，默认使用卡片视图。浏览器里已经保存过的 `viewMode` 会继续沿用。
- 卡片行以极简 (lobsters) 为底：标题、标签、域名、日期，以及编辑、删除。
- 左侧网站图标换成 48×48 封面缩略图，取书签 `meta.coverImage`。
- 没有封面，或图片加载失败时，同一位置回退为网站图标。
- 封面缩略图是按钮：双击打开原帖让 `post-cover` 重提；同时写入 UTags GM 存储与 webapp `localStorage`，前端收到通知后自动更新封面，无需手动刷新。

## 筛选栏

- 默认只显示 **Filter #1**，宽度为一栏。Filter #2 先留在筛选链里，但不显示。
- 在 Filter #1 里选出结果、并且剩下多于一条时，弹出 **Filter #2**，右侧书签列表同步缩小。
- 在 Filter #2 里再选出结果时，**Filter #1** 滑出视野，**Filter #3** 滑入。可视宽度保持两栏。
- 窄屏（宽度不超过 1300px）筛选区始终只露出一栏，靠横向滚动查看下一栏。
- 前面各栏已经选中的标签，不再出现在后面的栏里。当前栏仍保留自己选中的标签，以便取消。

## 涉及文件

- `../../start.bat`：一键安装依赖并启动本地预览。
- `src/config/view-modes.ts`：卡片项放到菜单首位。
- `src/stores/stores.ts`：默认 `viewMode` 改为 `card`。
- `src/types/bookmarks.ts`：列表项增加可选 `coverImage`。
- `src/components/BookmarkListItem.svelte`：卡片模式分支，并从 `meta.coverImage` 取出封面地址。
- `src/components/BookmarkListItemCard.svelte`：卡片行；封面按钮双击重提。
- `src/utils/bookmark-actions.ts`：`handleBookmarkCoverRefresh`。
- `src/App.svelte`：筛选栏按选中结果逐级展开，并保持两栏滑动。
- `src/components/CompositeFilters.svelte`：下一栏隐藏已选标签。
- （旁路）`utags-extension/utags-ext-post-cover.user.js`：识别 `#utags-refresh-cover` 并强制覆盖落盘。

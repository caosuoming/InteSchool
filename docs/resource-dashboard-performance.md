# 资源库与工作台性能优化（#1823、#1824）

## 实现

- `server/resource-page.ts`、`server/database.ts`、`server/runtime-db.ts`：资源列表在 PostgreSQL 中按当前教师、学校、学科、目录、类型、回收站及使用状态筛选，分页与计数均下推。`answerSheets` 将试卷和讲义统一排序分页，仅保留已生成版本、已发布且未删除的答题卡；使用不存在 `deleted_at` 的表结构，回收站以 `data_json.deletedAt` 判断。
- `server/lib/resource-list-projection.ts`：列表仅保留卡片摘要、章节/题数与受限长度预览。`sections`、`contentBlocks`、题目正文与 `annotationSummary` 不进入普通列表响应；编辑/预览详情仍读取完整正文，用户主动本地备份走显式完整资源接口。
- 试卷/讲义分页只把原稿计入总数，当前页关联拆解副本通过 `relatedItems` 返回，避免原稿与正稿跨页失配。目录关联 ID 由 SQL 聚合，父目录按同一资源去重计数。
- `server/domain/document-annotation-summary.ts`：不可变题目快照按 `WeakMap` 复用索引；可变测试快照保持每次重新构建。批量标注统计改专用单文档接口，不再随列表计算。
- `src/lib/resource-cache.ts`：目录与资源列表分别使用 2MB 配额，缓存键包含教师、学校、学科、筛选、排序、页码和页大小；超限摘要列表降级为最多 20 条的首屏缓存，不丢弃全部缓存。
- `server/domain/dashboard.ts`：一次返回工作台摘要，聚合待编辑课件、未扫描试卷，仅传标题、时间、状态；纠错附件只传数量，不返回 URL/文件名。
- `src/pages/dashboard/DashboardPage.tsx`：欢迎标题与统计卡片先渲染，合并摘要返回后渲染其他内容，待办/备课在浏览器空闲时请求，不再 `Promise.all` 阻塞整页。
- `server/database.ts`：题库总量与周新增使用 SQL 聚合；讲义统计最近 4 条，草稿摘要仅在聚合响应中返回。

## 本地证据

PGlite 回归测试使用 500 份含大题目正文的试卷、1492 份含章节与提取正文的讲义、459 份文档、25,000 道题：

- 试卷每页 20 份：16,781 bytes，36.2ms（单次本机运行）；
- 讲义每页 20 份：30,998 bytes，162.7ms（单次本机运行）；
- 题卡筛选仅返回有效答题卡，小于 100ms；
- 工作台聚合待办小于 50KB，首屏业务请求 1 个、延后合计 4 个，回归断言不超过 6 个；
- 397 个测试文件、3280 项测试通过；coverage lines 92.82%、functions 90.38%、statements 88.83%、branches 79.55%。

本地耗时只用于回归证明，不代替生产 PostgreSQL 基准，也不把 PGlite 初始化时间计入接口耗时。

## 线上复测

1. 使用诊断中的同一账号与数据集，在 DevTools Network 开启 Preserve log，分别打开题卡库、试卷库、讲义库和工作台。
2. 题卡库应出现 `lecture.listAnswerSheetPage`，不再调用全量 `lecture.listLectures` 或 `examPaper.listPapers`。查看 `Server-Timing: rpc;dur=...`，响应应为当前页摘要，未发布、缺版本或回收站记录不应出现。
3. 资源列表应调用 `listPaperPage`、`listLecturePage`、`listCoursewarePage`、`listMaterialPage`、`listDocumentPage`，`items` 为当前页，`total` 为服务端总数。检查响应体不包含 `contentBlocks`、完整章节正文、题目 stem/analysis、完整课件/素材正文或 `annotationSummary`。
4. 工作台应出现 `dashboard.getSummary`，页面先显示欢迎标题与统计卡片骨架；`dashboard.getPendingTodos`、`dashboardTodo.listTodoRecords`、备课列表在后续空闲阶段加载。对照旧版 12 个请求，检查业务请求数量与 Waterfall 是否收敛。
5. 记录相同账号和相同网络条件下的 Server-Timing、TTFB、下载体积、首屏可见时间，再与诊断中的约 20 秒题卡库、16 秒试卷库、17 秒工作台比较。

本地验证：`npm run lint`、`npm run check`、`npx vitest run --coverage --maxWorkers=4`、`npm run build`。

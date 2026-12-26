# 题库首屏性能优化（#1667）

## 实现

- `server/domain/knowledge.ts`：将四类目录的默认目录、个人目录及旧目录引用迁移放在数据库初始化和教师目录作用域变化时执行；树读取只读。分页结果附带当前页所需目录名称，隐藏目录无需提前请求。
- `server/database.ts`、`server/state-draft.ts`、`server/rpc.ts`：写事务按访问集合惰性克隆，未变化集合沿用不可变快照；持久化只序列化和 diff 变化集合。教师题目学科/学校索引按不可变 questions 快照缓存，快照更新时自动重建，不需要在教师资料中持久化冗余标志。
- `server/domain/question.ts`：按 lectures 和 examPapers 快照缓存使用次数。使用模式的已答过滤、掌握程度和薄弱程度排序在服务端分页前执行，保留原有排序规则及可见性条件。特殊排序仍可能需要在服务端扫描匹配题目，但不会把全部题干传给浏览器。
- `server/service-metadata.ts`、`src/services/question.ts`、`src/types/index.ts`：同步分页参数及返回结构。
- `src/pages/question-bank/QuestionBankPage.tsx`：普通进入同时加载分页题目和当前可见目录；目录不再等待列表首屏完成。筛选配置、资源篮、配额和本页学情仍按需读取，其他目录仅在切换标签后读取。使用模式统一使用分页接口。
- `src/services/knowledge.ts`、`server/domain/knowledge.ts`：四类目录默认 `includeCounts=false`，纯选择器显式关闭计数；确需显示静态题数的目录管理/编辑页显式开启。计数结果按不可变目录、教师、目录册和题库快照复用，不重复全量扫描。
- `server/domain/analytics.ts`、`server/database.ts`：本页校级得分率和作答人数在 PostgreSQL 聚合，按可读题、同校学生、每生最新已评分记录计算；不再把全量题目和答题记录读入 JavaScript。无 SQL 后端的工具仍使用原内存算法。
- `src/components/tree/TreeView.tsx`、`tree-index.ts`：一次遍历建立后代与节点索引，勾选使用 `Set`；节点行使用 `memo`，并通过每棵树独立的 Context 递归。保留可变高度的节点操作和关联区，不使用会改变搜索、拖拽与滚动语义的固定行高虚拟化。
- `src/pages/question-bank/QuestionBankPage.tsx`：旧目录占位使用 ref，新树到达不会触发额外一轮 state 渲染；占位只在当前目录缺失时显示。
- `server/database.ts`：默认最新排序的连续下一页使用有界 `(created_at,id)` 键集游标，最多缓存 128 个查询；直接跳页、回跳及其他排序仍使用兼容 OFFSET。推荐度排序建立表达式索引；最近使用时间的类型转换不满足 PostgreSQL 表达式索引的不可变要求，暂不建索引。目录 facets、必选目录过滤和关联目录少优先均下推 SQL，不再退回全量 JS。
- `server/database-resource-performance.test.ts`、`src/components/tree/tree-index.test.ts`：真实 PGlite 覆盖统计口径、三类目录 facets、重复时间戳及第 50 页游标；3000 节点 + 100 勾选计算预算为 20ms，并直接断言 memo 行不重复渲染。
- `src/services/knowledge.ts`：目录修改后清除题库及目录缓存。
- `src/lib/resource-cache.ts`：缓存支持更短有效期，目录及统计分别按教师、学校、学科和查询参数隔离，先读取缓存再后台刷新。目录缓存 5 分钟、统计缓存 30 秒。
- 测试覆盖目录迁移、只读 RPC、学科隔离、写事务集合隔离、使用模式分页及首屏懒加载。

## 验证

1. 使用有大量题目的教师账号，打开 DevTools Network，勾选 Preserve log，清空缓存后刷新题库。检查 `/api/rpc` 请求体及 Waterfall。
2. 普通管理模式中 `question.listQuestionPage` 与默认可见目录树应并行出现，目录请求不得等待列表 Promise 完成；`quota.getQuota`、`basket.listBaskets`、`analytics.getSchoolQuestionStats`（有当前页题目时）及筛选配置请求仍随后按需出现。未打开的知识点、思想方法、错因树请求不应出现。
3. 点击其他目录标签，应仅触发该目录的请求；页内再次切换到已经成功读取的目录，不应重复请求。当前页题目关联的目录名称不依赖隐藏树请求。
4. 切换至使用模式，翻页、按已答/未答、训练状态和薄弱程度排序。题库列表不再使用 `question.listQuestions`，每次分页响应仅含当前页题目。
5. 切换学校/学科，检查私有目录、题目及学情是否正确隔离；在个人身份下验证旧目录迁移后的引用。
6. 对比目录树 RPC 的等待时间和 TTFB，尤其关注其是否仍阻塞题库列表。具体耗时以同一账号和数据库的前后实测为准。

本地验证：`npm run lint`、`npm run check`、`npx vitest run --coverage --maxWorkers=4`、`npm run build`。性能预算关注纯计算耗时，线上收益仍需使用同一账号和数据库通过 Server-Timing/Waterfall 对比；不以 PGlite 初始化耗时代替生产 PostgreSQL 基准。

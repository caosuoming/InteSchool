# MathType 文档公式与末尾题目乱码

## 为什么故障常集中在文档末尾

MathType OLE/WMF 公式按文档顺序交给转换器。旧实现每 128 个公式调用一次 Ruby；超时、32 MB 输出上限或进程 stdout 损坏会让整个批次失败。文档末尾公式正好属于最后一个批次，因此一次故障会表现为最后几题整片公式不可见，而不是分散的单字符错误。

现在每 24 个公式一批。某批进程级失败后，每条公式只单独重试一次；成功结果不被失败批次覆盖。转换器完全不可用时保留原有的启动检查与错误语义。

## 无法识别时也必须可读

`GET /api/files/:id/assets/:relationshipId` 检测到 WMF/EMF 后，使用 `emf-converter` 和服务端 Canvas 真正生成 PNG，而不是仅添加 `officeMetafile` 查询参数。响应头 `X-Office-Metafile: converted` 表示转换成功；`placeholder` 表示返回明确写有“该公式为 MathType 格式且无法转换”的 PNG。浏览器不再收到无法解码的 WMF/EMF。

现有题目已经保存的 `officeMetafile` 图片 URL 无需迁移，刷新后会经过相同服务端转换。前端仍保留浏览器转换作为旧缓存兼容。拆解结果页显示检测到及未识别的 MathType 数量；后台拆解也保存这些提示。

## 教师处理建议

1. 优先使用 Word 原生公式。MathType 公式请在 Word 中选中后，通过“公式工具”转换为 Office 数学公式，再重新上传。
2. 不要只看切块数量：保留为图片的公式应逐题核对，尤其检查末尾几题。
3. 未识别公式较多时先修复原文再入库，避免把难编辑的图元公式复制到更多试卷。

## 历史数据只读排查

```bash
node scripts/audit-mathtype-records.mjs "$INTESCHOOL_DATABASE_URL"
# 或对脱敏的 app_records JSON 导出：
node scripts/audit-mathtype-records.mjs /secure/path/app-records.json
```

PostgreSQL 查询使用只读事务，仅读取 `questions`、`examPapers`、`lectures` 的 ID、学校及 JSON。脚本列出 WMF/EMF 引用与 U+E000–U+F8FF 私用区字符，不自动改写数据。命中后由教师对照原稿重新拆解；生产数据不可用时不能宣称已经完成历史扫描。

回归测试动态生成 132 个小型 MathType 对象，不将大型试卷或真实数据提交到仓库。

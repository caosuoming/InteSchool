#!/usr/bin/env node
/** 只读排查历史题目中的 Office 图元引用和私用区字符，不写回数据库。 */
import { readFile } from "node:fs/promises";
import process from "node:process";
import pg from "pg";

const COLLECTIONS = ["questions", "examPapers", "lectures"];
const METAFILE = /(?:\.(?:wmf|emf)(?:[?)"'\s]|$)|officeMetafile(?:=|%3D)(?:wmf|emf)|data-office-metafile)/i;
const PRIVATE_USE = /[\uE000-\uF8FF]/u;

function inspectRecords(records) {
  const findings = [];
  let scanned = 0;
  for (const record of records) {
    if (!COLLECTIONS.includes(record.collection)) continue;
    scanned += 1;
    const data = typeof record.data_json === "string" ? record.data_json : JSON.stringify(record.data_json ?? record.data ?? {});
    const metafileReferences = data.match(/(?:\.(?:wmf|emf)(?:[?)"'\s]|$)|officeMetafile(?:=|%3D)(?:wmf|emf)|data-office-metafile)/gi) || [];
    const privateUseCharacters = [...new Set(data.match(/[\uE000-\uF8FF]/gu) || [])];
    if (!metafileReferences.length && !privateUseCharacters.length) continue;
    findings.push({
      collection: record.collection,
      id: record.id,
      schoolId: record.school_id ?? record.schoolId ?? null,
      metafileReferenceCount: metafileReferences.length,
      privateUseCharacters: privateUseCharacters.map((character) => `U+${character.codePointAt(0).toString(16).toUpperCase()}`),
    });
  }
  return { scanned, affected: findings.length, findings };
}

async function readPostgres(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    // SET TRANSACTION READ ONLY 防止误执行任何写操作；SELECT 明确限定字段和集合。
    await client.query("BEGIN READ ONLY");
    const result = await client.query(
      "SELECT collection, id, school_id, data_json FROM app_records WHERE collection = ANY($1::text[]) ORDER BY collection, id",
      [COLLECTIONS],
    );
    await client.query("ROLLBACK");
    return result.rows;
  } finally {
    await client.end();
  }
}

async function readExport(path) {
  const parsed = JSON.parse(await readFile(path, "utf8"));
  const records = Array.isArray(parsed) ? parsed : parsed.records;
  if (!Array.isArray(records)) throw new Error("JSON 导出应为记录数组，或包含 records 数组");
  return records.map((record) => ({
    collection: record.collection,
    id: record.id,
    school_id: record.school_id ?? record.schoolId,
    data_json: record.data_json ?? record.data ?? record,
  }));
}

const source = process.argv[2] || process.env.INTESCHOOL_DATABASE_URL;
if (!source) {
  console.error("用法：node scripts/audit-mathtype-records.mjs <PostgreSQL连接串|只读JSON导出路径>\n也可设置 INTESCHOOL_DATABASE_URL。脚本只执行只读查询。");
  process.exitCode = 2;
} else {
  try {
    const records = /^postgres(?:ql)?:\/\//i.test(source) ? await readPostgres(source) : await readExport(source);
    const report = inspectRecords(records);
    console.log(JSON.stringify(report, null, 2));
    if (report.affected) console.error(`发现 ${report.affected} 条待复查记录；请人工核对原稿后重新拆解，脚本未修改数据。`);
  } catch (error) {
    console.error(`历史公式排查失败：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

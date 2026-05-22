import { NextRequest, NextResponse } from "next/server";
import { enrichPapersMetadata } from "@/lib/paperMetadata";
import * as fs from "fs";
import * as path from "path";

const PAPERS_JSON_PATH = path.join(process.cwd(), "public", "paper", "papers.json");

/**
 * POST /api/papers/enrich
 *
 * 手动触发论文元数据补全流程
 *
 * 功能：
 * 1. 从 PDF 前几页提取标题、摘要、引言
 * 2. 联网查询缺失的年份
 * 3. 写回 papers.json（带备份）
 * 4. 失败信息写入日志
 *
 * 请求体（可选）：
 * {
 *   "ids": ["P009", "P010"],
 *   "statusFilter": "pending_enrich",
 *   "batchSize": 5
 * }
 */
export async function POST(request: NextRequest) {
  console.log("[enrich] 收到元数据补全请求");

  let ids: string[] | undefined;
  let statusFilter: string | undefined;
  let batchSize: number | undefined;

  try {
    const body = await request.json();
    ids = body.ids;
    statusFilter = body.statusFilter;
    batchSize = body.batchSize;
    if (ids) {
      console.log(`[enrich] requestedIds 数量：${ids.length}`);
      console.log(`[enrich] requestedIds: ${ids.join(", ")}`);
    }
    if (statusFilter) {
      console.log(`[enrich] statusFilter: ${statusFilter}`);
    }
    if (batchSize) {
      console.log(`[enrich] batchSize: ${batchSize}`);
    }
  } catch {
    console.log("[enrich] 无请求体，使用默认逻辑");
  }

  try {
    // 读取当前 papers.json 以计算过滤后的目标 ID
    let papers: Array<{ id: string; metadataStatus?: string }> = [];
    try {
      const content = fs.readFileSync(PAPERS_JSON_PATH, "utf-8");
      papers = JSON.parse(content);
    } catch {
      // 忽略
    }

    // 计算 finalTargetIds
    const finalTargetIds = papers
      .filter((paper) => {
        if (ids && !ids.includes(paper.id)) {
          return false;
        }
        if (statusFilter && paper.metadataStatus !== statusFilter) {
          return false;
        }
        return true;
      })
      .map((p) => p.id);

    console.log(`[enrich] finalTargetIds 数量：${finalTargetIds.length}`);
    console.log(`[enrich] finalTargetIds: ${finalTargetIds.join(", ")}`);

    // 计算 skippedIds
    const allIds = papers.map((p) => p.id);
    const skippedIds = allIds.filter((id) => !finalTargetIds.includes(id));
    console.log(`[enrich] skippedIds 数量：${skippedIds.length}`);
    if (skippedIds.length <= 20) {
      console.log(`[enrich] skippedIds: ${skippedIds.join(", ")}`);
    }

    const result = await enrichPapersMetadata({ ids, statusFilter, batchSize });

    return NextResponse.json({
      success: true,
      updatedCount: result.updatedCount,
      issueCount: result.issueCount,
      results: result.results,
    });
  } catch (error) {
    console.error("[enrich] 元数据补全失败:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "未知错误",
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/papers/enrich
 *
 * 返回元数据补全状态说明
 */
export async function GET() {
  return NextResponse.json({
    description: "论文元数据补全 API",
    usage: "POST /api/papers/enrich 触发元数据补全流程",
    features: [
      "从 PDF 前几页提取 correctedTitle、abstractSnippet、introSnippet",
      "联网查询缺失的发表年份（OpenAlex / Semantic Scholar / Crossref）",
      "写回 papers.json 前自动备份",
      "失败信息记录到 logs/metadata-issues.jsonl",
    ],
    warnings: [
      "此 API 会修改 papers.json，请先确认已有备份",
      "年份查询仅当 confidence >= 0.85 时才写回",
      "PDF 解析依赖 pdf-parse 模块",
    ],
  });
}

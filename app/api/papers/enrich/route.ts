import { NextResponse } from "next/server";
import { enrichPapersMetadata } from "@/lib/paperMetadata";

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
 */
export async function POST() {
  console.log("[enrich] 收到元数据补全请求");

  try {
    const result = await enrichPapersMetadata();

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

import { NextRequest, NextResponse } from "next/server";
import {
  analyzePaperRelevanceWithQwen,
  isQwenAvailable,
  type PaperRelevanceResult,
} from "@/lib/llm/qwen";

export interface AIRelevanceRequest {
  keywords: string;
  detailDescription?: string;
  abstractText?: string;
  papers: Array<{
    id: string;
    title: string;
  }>;
}

export interface AIRelevanceResponse {
  results: PaperRelevanceResult[];
  source: "qwen" | "local-title-fallback";
  shouldFallbackToLocal?: boolean;
  message?: string;
}

/**
 * POST /api/ai/relevance
 *
 * 使用 Qwen 大模型对论文进行相关性判断
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const {
      keywords,
      detailDescription,
      abstractText,
      papers,
    }: AIRelevanceRequest = body;

    // 参数验证
    if (!keywords || typeof keywords !== "string") {
      return NextResponse.json<AIRelevanceResponse>(
        {
          results: [],
          source: "local-title-fallback",
          shouldFallbackToLocal: true,
          message: "缺少关键词参数",
        },
        { status: 400 }
      );
    }

    if (!Array.isArray(papers) || papers.length === 0) {
      return NextResponse.json<AIRelevanceResponse>(
        {
          results: [],
          source: "local-title-fallback",
          shouldFallbackToLocal: true,
          message: "论文列表为空",
        },
        { status: 400 }
      );
    }

    // 检查 Qwen API 是否可用
    if (!isQwenAvailable()) {
      console.log("[ai/relevance] Qwen API 不可用，返回 fallback");
      return NextResponse.json<AIRelevanceResponse>(
        {
          results: [],
          source: "local-title-fallback",
          shouldFallbackToLocal: true,
          message:
            "AI 相关性判断暂时不可用，当前展示本地标题检索结果。",
        }
      );
    }

    // 调用 Qwen API
    console.log(
      "[ai/relevance] 开始调用 Qwen，论文数量:",
      papers.length
    );

    const results = await analyzePaperRelevanceWithQwen({
      keywords,
      detailDescription,
      abstractText,
      papers,
    });

    console.log(
      "[ai/relevance] Qwen 分析完成，结果数量:",
      results.length
    );

    return NextResponse.json<AIRelevanceResponse>({
      results,
      source: "qwen",
    });
  } catch (error) {
    console.error("[ai/relevance] 错误:", error);

    const errorMessage =
      error instanceof Error ? error.message : "未知错误";

    // 任何错误都返回 fallback 响应，不暴露错误细节给前端
    return NextResponse.json<AIRelevanceResponse>(
      {
        results: [],
        source: "local-title-fallback",
        shouldFallbackToLocal: true,
        message: `AI 相关性判断失败：${errorMessage}`,
      },
      { status: 500 }
    );
  }
}

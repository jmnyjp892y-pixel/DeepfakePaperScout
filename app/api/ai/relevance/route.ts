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
  batchSize?: number;
  papers: Array<{
    id: string;
    title: string;
    abstractSnippet?: string;
    introSnippet?: string;
    sectionSnippets?: {
      methodSnippet?: string;
      experimentSnippet?: string;
      datasetSnippet?: string;
      ablationSnippet?: string;
      generalizationSnippet?: string;
      spatialFrequencySnippet?: string;
    };
  }>;
}

export interface AIRelevanceResponse {
  results: PaperRelevanceResult[];
  source: "qwen" | "qwen_partial_fallback" | "local-title-fallback";
  shouldFallbackToLocal?: boolean;
  message?: string;
  fallbackBatchIds?: string[][];
}

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize));
  }
  return chunks;
}

function createFallbackResult(
  paper: AIRelevanceRequest["papers"][number],
  keywords: string
): PaperRelevanceResult {
  const keywordTokens = keywords
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const title = paper.title.toLowerCase();
  const hasKeywordInTitle = keywordTokens.some((token) => title.includes(token));

  return {
    id: paper.id,
    label: hasKeywordInTitle ? "extended" : "not_recommended",
    relevanceScore: hasKeywordInTitle ? 55 : 25,
    relevanceReason: hasKeywordInTitle
      ? "AI 分析暂不可用，当前仅根据标题关键词保守判断为扩展阅读。"
      : "AI 分析暂不可用，标题与检索词匹配不足，暂不推荐。",
    reviewCategory: hasKeywordInTitle ? "本地标题兜底结果" : "暂不推荐",
    supportedClaim: hasKeywordInTitle
      ? "该论文可作为主题相关的本地参考文献，需后续补充 AI 证据分析。"
      : "当前缺少足够证据支撑该论文与检索需求相关。",
    abstractRelevanceAnalysis: {
      userNeed: "",
      abstractSummary: "AI 摘要级相关性分析暂不可用。",
      matchPoints: "",
      limitations: "AI 摘要级分析暂不可用，当前只能基于标题/本地字段判断，尚无法确认论文是否在摘要中覆盖用户关注的具体方法、实验和数据集证据。",
      finalLabelReason: "fallback",
    },
    sectionRelevanceAnalysis: {
      userNeed: "",
      evidenceLevel: "fallback",
      matchedSections: [],
      evidenceSummary: "AI 局部章节证据分析暂不可用。",
      matchPoints: "",
      limitations: "AI 局部章节证据分析暂不可用，当前尚未基于方法、实验、数据集、消融和泛化片段验证该论文与用户诉求的精确匹配程度。",
      finalDecision: "fallback",
    },
  };
}

/**
 * POST /api/ai/relevance
 *
 * 使用 Qwen 大模型对论文进行相关性判断。
 * 扩库后采用小批量调用：单批失败只回退该批，避免全量 fallback。
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const {
      keywords,
      detailDescription,
      abstractText,
      papers,
      batchSize,
    }: AIRelevanceRequest = body;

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

    if (!isQwenAvailable()) {
      console.log("[ai/relevance] Qwen API 不可用，返回 fallback");
      return NextResponse.json<AIRelevanceResponse>({
        results: papers.map((paper) =>
          createFallbackResult(paper, keywords)
        ),
        source: "local-title-fallback",
        shouldFallbackToLocal: false,
        message: "AI 相关性判断暂时不可用，当前展示本地标题兜底结果。",
      });
    }

    const safeBatchSize = Math.min(Math.max(Number(batchSize) || 5, 1), 5);
    const batches = chunkArray(papers, safeBatchSize);
    const mergedResults: PaperRelevanceResult[] = [];
    const fallbackBatchIds: string[][] = [];

    console.log("[ai/relevance] 开始分批调用 Qwen", {
      paperCount: papers.length,
      batchSize: safeBatchSize,
      batchCount: batches.length,
    });

    for (const [batchIndex, batch] of batches.entries()) {
      const batchIds = batch.map((paper) => paper.id);
      const startedAt = Date.now();

      try {
        console.log("[ai/relevance] batch start", {
          batchIndex: batchIndex + 1,
          batchIds,
        });

        const batchResults = await analyzePaperRelevanceWithQwen({
          keywords,
          detailDescription,
          abstractText,
          papers: batch,
        });

        const latencyMs = Date.now() - startedAt;
        const resultIds = new Set(batchResults.map((result) => result.id));
        const missingPapers = batch.filter((paper) => !resultIds.has(paper.id));

        mergedResults.push(...batchResults);

        if (missingPapers.length > 0) {
          fallbackBatchIds.push(missingPapers.map((paper) => paper.id));
          mergedResults.push(
            ...missingPapers.map((paper) =>
              createFallbackResult(paper, keywords)
            )
          );
        }

        console.log("[ai/relevance] batch success", {
          batchIndex: batchIndex + 1,
          batchIds,
          latencyMs,
          resultCount: batchResults.length,
          missingCount: missingPapers.length,
        });
      } catch (error) {
        const latencyMs = Date.now() - startedAt;
        const errorMessage = error instanceof Error ? error.message : "未知错误";
        fallbackBatchIds.push(batchIds);
        mergedResults.push(
          ...batch.map((paper) => createFallbackResult(paper, keywords))
        );

        console.warn("[ai/relevance] batch fallback", {
          batchIndex: batchIndex + 1,
          batchIds,
          latencyMs,
          errorMessage,
        });
      }
    }

    const source =
      fallbackBatchIds.length === 0
        ? "qwen"
        : fallbackBatchIds.length === batches.length
          ? "local-title-fallback"
          : "qwen_partial_fallback";

    console.log("[ai/relevance] 分析完成", {
      resultCount: mergedResults.length,
      source,
      fallbackBatchCount: fallbackBatchIds.length,
    });

    return NextResponse.json<AIRelevanceResponse>({
      results: mergedResults,
      source,
      shouldFallbackToLocal: false,
      fallbackBatchIds,
      message:
        fallbackBatchIds.length > 0
          ? "部分批次 AI 分析失败，已对失败批次使用本地兜底结果。"
          : undefined,
    });
  } catch (error) {
    console.error("[ai/relevance] 错误:", error);

    const errorMessage =
      error instanceof Error ? error.message : "未知错误";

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

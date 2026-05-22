import { NextRequest, NextResponse } from "next/server";
import {
  generatePaperSynthesisWithQwen,
  isQwenAvailable,
  type PaperSynthesis,
  type PaperSynthesisInput,
} from "@/lib/llm/qwen";

export interface SynthesisRequest {
  keywords: string;
  detailDescription?: string;
  abstractText?: string;
  papers: PaperSynthesisInput[];
}

export interface SynthesisResponse {
  synthesis: PaperSynthesis | null;
  source: "qwen" | "synthesis-fallback";
  message?: string;
}

/**
 * POST /api/ai/synthesis
 *
 * 使用 Qwen 大模型生成多论文综合分析
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const {
      keywords,
      detailDescription,
      abstractText,
      papers,
    }: SynthesisRequest = body;

    // 参数验证
    if (!keywords || typeof keywords !== "string") {
      return NextResponse.json<SynthesisResponse>(
        {
          synthesis: null,
          source: "synthesis-fallback",
          message: "缺少关键词参数",
        },
        { status: 400 }
      );
    }

    if (!Array.isArray(papers) || papers.length === 0) {
      return NextResponse.json<SynthesisResponse>(
        {
          synthesis: null,
          source: "synthesis-fallback",
          message: "论文列表为空",
        },
        { status: 400 }
      );
    }

    // 检查 Qwen API 是否可用
    if (!isQwenAvailable()) {
      console.log("[ai/synthesis] Qwen API 不可用，返回 fallback");
      return NextResponse.json<SynthesisResponse>({
        synthesis: null,
        source: "synthesis-fallback",
        message: "AI 综合分析暂不可用。",
      });
    }

    // 调用 Qwen API
    console.log(
      "[ai/synthesis] 开始调用 Qwen 合成分析，论文数量:",
      papers.length
    );

    const synthesis = await generatePaperSynthesisWithQwen({
      keywords,
      detailDescription,
      abstractText,
      papers,
    });

    console.log(
      "[ai/synthesis] Qwen 合成分析完成"
    );

    return NextResponse.json<SynthesisResponse>({
      synthesis,
      source: "qwen",
    });
  } catch (error) {
    console.error("[ai/synthesis] 错误:", error);

    const errorMessage =
      error instanceof Error ? error.message : "未知错误";

    // Qwen 超时：返回 fallback
    if (errorMessage === "QWEN_TIMEOUT") {
      console.log("[ai/synthesis] Qwen 超时，返回 fallback");
      return NextResponse.json<SynthesisResponse>({
        synthesis: null,
        source: "synthesis-fallback",
        message: "AI 综合分析生成超时，暂不可用。",
      });
    }

    // 其他错误：返回 fallback 响应
    return NextResponse.json<SynthesisResponse>(
      {
        synthesis: null,
        source: "synthesis-fallback",
        message: `AI 综合分析生成失败：${errorMessage}`,
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/ai/synthesis
 *
 * 返回综合分析 API 说明
 */
export async function GET() {
  return NextResponse.json({
    description: "多论文综合分析 API",
    usage: "POST /api/ai/synthesis 生成综合分析",
    features: [
      "基于论文列表生成整体总结",
      "划分研究方向并分配论文",
      "生成优先阅读列表",
      "分析当前检索结果的局限性",
      "给出下一步阅读建议",
    ],
    requestFormat: {
      keywords: "检索关键词",
      detailDescription: "可选，细节描述",
      abstractText: "可选，用户研究摘要",
      papers: "论文数组，包含 id、title、year、label 等字段",
    },
    responseFormat: {
      synthesis: "综合分析结果对象",
      source: "qwen 或 synthesis-fallback",
      message: "可选，错误或提示信息",
    },
    warnings: [
      "此 API 调用 Qwen 大模型，可能耗时较长",
      "综合分析基于提供的论文信息，不会阅读全文",
      "失败时返回 fallback，不影响论文列表展示",
    ],
  });
}

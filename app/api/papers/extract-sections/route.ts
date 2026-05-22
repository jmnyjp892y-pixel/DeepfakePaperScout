import { NextRequest, NextResponse } from "next/server";
import * as fs from "fs";
import * as path from "path";
import { extractPdfTextFromPublic } from "@/lib/pdf/extractPdfText";
import {
  extractRelevantSectionsFromText,
  savePaperSectionsToCache,
  logSectionExtractionIssue,
} from "@/lib/paperSections";

const PAPERS_JSON_PATH = path.join(
  process.cwd(),
  "public",
  "paper",
  "papers.json"
);

export interface ExtractSectionsRequest {
  ids?: string[];
  statusFilter?: string;
  excludeIds?: string[];
  maxPages?: number;
  force?: boolean;
}

export interface ExtractSectionsResult {
  id: string;
  status: "extracted" | "partial" | "not_found" | "issue";
  matchedKeywords?: string[];
  sectionFile?: string;
  reason: string;
}

export interface ExtractSectionsResponse {
  processedCount: number;
  successCount: number;
  issueCount: number;
  results: ExtractSectionsResult[];
}

/**
 * POST /api/papers/extract-sections
 *
 * 手动触发 PDF 局部章节片段提取
 *
 * 功能：
 * 1. 从 public/paper/ 读取 PDF 文件
 * 2. 提取前 N 页文本
 * 3. 按关键词提取局部片段
 * 4. 保存到 data/paper-sections/{id}.sections.json
 * 5. 失败信息记录到 logs/section-extraction-issues.jsonl
 */
export async function POST(request: NextRequest) {
  console.log("[sections] 收到局部片段提取请求");

  // 安全解析请求体：允许空 body
  let body: ExtractSectionsRequest = {};
  try {
    const text = await request.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    // JSON 解析失败时使用默认值
    body = {};
  }

  const { ids, statusFilter, excludeIds, maxPages = 20, force = false }: ExtractSectionsRequest = body;

  try {
    // 读取 papers.json
    let papers: Array<{ id: string; file: string; title: string; metadataStatus?: string; abstractSnippet?: string; introSnippet?: string }> = [];
    try {
      const content = fs.readFileSync(PAPERS_JSON_PATH, "utf-8");
      papers = JSON.parse(content);
      console.log("[sections] 读取 papers.json，共", papers.length, "篇论文");
    } catch (error) {
      console.error("[sections] 读取 papers.json 失败:", error);
      return NextResponse.json(
        {
          success: false,
          error: "无法读取 papers.json",
        },
        { status: 500 }
      );
    }

    // 确定要处理的论文列表
    let papersToProcess = papers;

    // 如果指定了 ids，只处理这些
    if (ids && ids.length > 0) {
      papersToProcess = papers.filter((p) => ids.includes(p.id));
      console.log("[sections] 指定 ID 范围，过滤后", papersToProcess.length, "篇论文");
    }

    // 如果指定了 statusFilter，只处理对应状态的论文
    if (statusFilter) {
      papersToProcess = papersToProcess.filter((p) => p.metadataStatus === statusFilter);
      console.log("[sections] statusFilter =", statusFilter, ", 过滤后", papersToProcess.length, "篇论文");
    }

    // 如果指定了 excludeIds，排除这些论文
    if (excludeIds && excludeIds.length > 0) {
      papersToProcess = papersToProcess.filter((p) => !excludeIds.includes(p.id));
      console.log("[sections] excludeIds =", excludeIds.join(", "), ", 过滤后", papersToProcess.length, "篇论文");
    }

    if (papersToProcess.length === 0) {
      return NextResponse.json<ExtractSectionsResponse>({
        processedCount: 0,
        successCount: 0,
        issueCount: 0,
        results: [],
      });
    }

    const results: ExtractSectionsResult[] = [];
    let successCount = 0;
    let issueCount = 0;
    let skippedExistingCount = 0;

    // 逐篇处理
    for (const paper of papersToProcess) {
      console.log(`[sections] 处理论文 ${paper.id}: ${paper.title}`);

      // 检查 section 文件是否已存在
      const sectionsDir = path.join(process.cwd(), "data", "paper-sections");
      const sectionFile = path.join(sectionsDir, `${paper.id}.sections.json`);
      const sectionExists = fs.existsSync(sectionFile);

      // 如果 force=false 且文件已存在，跳过
      if (!force && sectionExists) {
        console.log(`[sections] ${paper.id} section 文件已存在，跳过 (force=false)`);
        results.push({
          id: paper.id,
          status: "extracted",
          matchedKeywords: [],
          sectionFile: sectionFile,
          reason: "已存在，跳过",
        });
        skippedExistingCount++;
        continue;
      }

      try {
        // 1. 提取 PDF 文本
        let pdfText: string;
        try {
          const extractResult = await extractPdfTextFromPublic(
            paper.file,
            maxPages
          );
          pdfText = extractResult.text;
          console.log(
            `[sections] ${paper.id} PDF 提取成功，${extractResult.extractedPages} 页`
          );
        } catch (error) {
          throw new Error(
            `PDF 提取失败：${error instanceof Error ? error.message : "未知错误"}`
          );
        }

        // 2. 提取局部片段
        const sectionsResult = extractRelevantSectionsFromText({
          paperId: paper.id,
          title: paper.title,
          text: pdfText,
        });

        console.log(
          `[sections] ${paper.id} 片段提取完成，状态：${sectionsResult.extractionStatus}, 关键词：${sectionsResult.matchedKeywords.length}`
        );

        // 3. 保存到缓存文件
        const cacheFile = savePaperSectionsToCache(
          paper.id,
          paper.title,
          paper.file,
          sectionsResult
        );

        results.push({
          id: paper.id,
          status: sectionsResult.extractionStatus,
          matchedKeywords: sectionsResult.matchedKeywords,
          sectionFile: cacheFile,
          reason: "",
        });

        successCount++;
      } catch (error) {
        console.error(
          `[sections] 处理论文 ${paper.id} 失败:`,
          error instanceof Error ? error.message : error
        );

        results.push({
          id: paper.id,
          status: "issue",
          matchedKeywords: [],
          sectionFile: undefined,
          reason: error instanceof Error ? error.message : "未知错误",
        });

        issueCount++;

        // 记录问题日志
        await logSectionExtractionIssue(paper, {
          status: "issue",
          matchedKeywords: [],
          reason: error instanceof Error ? error.message : "未知错误",
        });
      }
    }

    console.log(
      `[sections] 完成：处理 ${papersToProcess.length} 篇，成功 ${successCount} 篇，跳过 ${skippedExistingCount} 篇，问题 ${issueCount} 篇`
    );

    return NextResponse.json<ExtractSectionsResponse>({
      processedCount: papersToProcess.length,
      successCount,
      issueCount,
      results,
    });
  } catch (error) {
    console.error("[sections] 处理请求失败:", error);

    return NextResponse.json(
      {
        processedCount: 0,
        successCount: 0,
        issueCount: 1,
        results: [],
        error: error instanceof Error ? error.message : "未知错误",
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/papers/extract-sections
 *
 * 返回局部片段提取 API 说明
 */
export async function GET() {
  return NextResponse.json({
    description: "PDF 局部章节片段提取 API",
    usage: "POST /api/papers/extract-sections 触发片段提取",
    features: [
      "从 PDF 前 N 页提取方法、实验、数据集、消融、泛化、空间/频域片段",
      "按关键词匹配并截取上下文",
      "保存到 data/paper-sections/{id}.sections.json",
      "失败信息记录到 logs/section-extraction-issues.jsonl",
    ],
    requestFormat: {
      ids: "可选，指定要处理的论文 ID 列表，不传则处理全部",
      statusFilter: "可选，过滤 metadataStatus，如 'enriched'",
      excludeIds: "可选，排除的论文 ID 列表",
      maxPages: "可选，最大提取页数，默认 20",
      force: "可选，是否覆盖已存在的 section 文件，默认 false",
    },
    responseFormat: {
      processedCount: "处理的论文总数",
      successCount: "成功提取的论文数",
      issueCount: "有问题的论文数",
      results: "每篇论文的处理结果",
    },
    warnings: [
      "此 API 会解析 PDF 文件，大量论文可能耗时较长",
      "提取结果仅基于关键词匹配，不保证语义准确",
      "请先确认 PDF 文件存在于 public/paper/ 目录",
    ],
  });
}

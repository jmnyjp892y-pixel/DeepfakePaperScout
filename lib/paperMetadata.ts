/**
 * 论文元数据补全模块
 *
 * 功能：
 * 1. 读取 public/paper/papers.json
 * 2. 从 PDF 前几页提取元数据
 * 3. 联网查询年份
 * 4. 写回 papers.json（带备份）
 * 5. 失败信息写入 logs/metadata-issues.jsonl
 */

import * as fs from "fs";
import * as path from "path";
import { extractPdfFromPublic } from "@/lib/pdf/extractPdfFirstPages";
import { extractPaperMetadataWithQwen } from "@/lib/llm/qwen";
import { findPublicationYearByTitle } from "@/lib/scholarSearch";

export interface PaperEnrichResult {
  id: string;
  file: string;
  oldTitle: string;
  correctedTitle?: string;
  oldYear?: number;
  newYear?: number;
  status: "updated" | "skipped" | "issue";
  reason: string;
  updatedFields?: string[];
  issues?: Array<{
    type: string;
    reason: string;
    details?: unknown;
  }>;
}

export interface EnrichPapersMetadataOptions {
  /** 指定要处理的论文 ID 列表，不传则处理全部 */
  ids?: string[];
  /** 状态过滤，如 "pending_enrich"，不传则不过滤 */
  statusFilter?: string;
  /** 批次大小，默认 5 */
  batchSize?: number;
}

export interface EnrichPapersMetadataResult {
  updatedCount: number;
  issueCount: number;
  results: PaperEnrichResult[];
}

interface PapersJsonEntry {
  id: string;
  file: string;
  title: string;
  year?: number;
  abstractSnippet?: string;
  introSnippet?: string;
  metadataStatus?: string;
  metadataSource?: string;
  [key: string]: unknown;
}

const PAPERS_JSON_PATH = path.join(process.cwd(), "public", "paper", "papers.json");
const METADATA_ISSUES_LOG_PATH = path.join(
  process.cwd(),
  "logs",
  "metadata-issues.jsonl"
);

/**
 * 补全论文元数据
 *
 * @param options 可选配置
 * @returns 补全结果
 */
export async function enrichPapersMetadata(options?: EnrichPapersMetadataOptions): Promise<EnrichPapersMetadataResult> {
  const results: PaperEnrichResult[] = [];
  let updatedCount = 0;
  let issueCount = 0;

  console.log("[metadata] 开始元数据补全流程...");
  if (options?.ids) {
    console.log(`[metadata] 指定 ID 范围：${options.ids.length} 篇`);
  }
  if (options?.statusFilter) {
    console.log(`[metadata] 状态过滤：${options.statusFilter}`);
  }

  // 1. 读取 papers.json
  let papers: PapersJsonEntry[] = [];
  try {
    const content = fs.readFileSync(PAPERS_JSON_PATH, "utf-8");
    papers = JSON.parse(content);
    console.log("[metadata] 读取 papers.json，共", papers.length, "篇论文");
  } catch (error) {
    console.error("[metadata] 读取 papers.json 失败:", error);
    throw new Error("无法读取 papers.json");
  }

  if (papers.length === 0) {
    console.warn("[metadata] papers.json 为空");
    return { updatedCount: 0, issueCount: 0, results: [] };
  }

  // 2. 过滤论文
  const papersToProcess = papers.filter((paper) => {
    // 如果指定了 ID 列表，只处理在列表中的
    if (options?.ids && !options.ids.includes(paper.id)) {
      return false;
    }
    // 如果指定了状态过滤，只处理匹配的
    if (options?.statusFilter && paper.metadataStatus !== options.statusFilter) {
      return false;
    }
    return true;
  });

  console.log(`[metadata] 过滤后待处理：${papersToProcess.length} 篇`);

  if (papersToProcess.length === 0) {
    console.log("[metadata] 无待处理论文");
    return { updatedCount: 0, issueCount: 0, results: [] };
  }

  // 3. 创建备份
  const backupPath = createBackup(papers);
  console.log("[metadata] 备份已创建:", backupPath);

  let hasChanges = false;

  // 4. 逐篇处理
  for (const paper of papersToProcess) {
    console.log(`[metadata] 处理论文 ${paper.id}: ${paper.title}`);

    try {
      const result = await processSinglePaper(paper);
      results.push(result);

      if (result.status === "updated") {
        updatedCount++;
        hasChanges = true;
        // paper 对象已经在 processSinglePaper 中直接更新
        console.log(`[metadata] ${paper.id} 已更新：${result.updatedFields?.join(", ")}`);
      }

      // 只要存在 issues，就必须记录问题日志；即使该论文同时有字段更新，也不能丢失 issue。
      if (result.issues && result.issues.length > 0) {
        issueCount++;
        console.log(
          `[metadata] ${paper.id} 有问题：${result.issues.map((i) => i.type).join(", ")}`
        );
        await logMetadataIssue(paper, result);
      }
    } catch (error) {
      console.error(
        `[metadata] 处理论文 ${paper.id} 失败:`,
        error instanceof Error ? error.message : error
      );
      results.push({
        id: paper.id,
        file: paper.file,
        oldTitle: paper.title,
        status: "issue",
        reason: `处理失败：${error instanceof Error ? error.message : "未知错误"}`,
      });
      issueCount++;
      await logMetadataIssue(paper, {
        id: paper.id,
        file: paper.file,
        oldTitle: paper.title,
        status: "issue",
        reason: `处理失败：${error instanceof Error ? error.message : "未知错误"}`,
      });
    }
  }

  // 5. 如果有变更，写回 papers.json
  if (hasChanges) {
    try {
      fs.writeFileSync(PAPERS_JSON_PATH, JSON.stringify(papers, null, 2), "utf-8");
      console.log("[metadata] 已写回 papers.json");
    } catch (error) {
      console.error("[metadata] 写回 papers.json 失败:", error);
      throw new Error("写回 papers.json 失败");
    }
  } else {
    console.log("[metadata] 无变更，跳过写回");
  }

  console.log(
    `[metadata] 完成：更新 ${updatedCount} 篇，问题 ${issueCount} 篇`
  );

  return { updatedCount, issueCount, results };
}

/**
 * 创建备份文件
 */
function createBackup(papers: PapersJsonEntry[]): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupFileName = `papers.backup.${timestamp}.json`;
  const backupPath = path.join(process.cwd(), "public", "paper", backupFileName);

  fs.writeFileSync(backupPath, JSON.stringify(papers, null, 2), "utf-8");

  return backupPath;
}

/**
 * 处理单篇论文
 */
async function processSinglePaper(
  paper: PapersJsonEntry
): Promise<PaperEnrichResult> {
  const result: PaperEnrichResult = {
    id: paper.id,
    file: paper.file,
    oldTitle: paper.title,
    oldYear: paper.year || 0,
    status: "skipped",
    reason: "",
    updatedFields: [],
    issues: [],
  };

  const updatedFields: string[] = [];

  // 1. 提取 PDF 前几页文本
  let firstPagesText: string;
  try {
    const extractResult = await extractPdfFromPublic(paper.file, 3);
    firstPagesText = extractResult.text;
    console.log(
      `[metadata] ${paper.id} PDF 提取成功，${extractResult.pageCountExtracted} 页`
    );
  } catch (error) {
    result.status = "issue";
    result.reason = `PDF 提取失败：${error instanceof Error ? error.message : "未知错误"}`;
    result.issues?.push({
      type: "pdf_extraction_failed",
      reason: result.reason,
    });
    return result;
  }

  // 2. 调用 Qwen 提取元数据
  let metadata: Awaited<
    ReturnType<typeof extractPaperMetadataWithQwen>
  >;
  try {
    metadata = await extractPaperMetadataWithQwen({
      id: paper.id,
      existingTitle: paper.title,
      firstPagesText,
    });
    console.log(
      `[metadata] ${paper.id} Qwen 提取完成，置信度：${metadata.confidence}`
    );
    console.log(
      `[metadata] ${paper.id} abstractSnippet 长度：${metadata.abstractSnippet?.length ?? 0}`
    );
    console.log(
      `[metadata] ${paper.id} introSnippet 长度：${metadata.introSnippet?.length ?? 0}`
    );
    console.log(`[metadata] ${paper.id} notes：${metadata.notes}`);
  } catch (error) {
    result.status = "issue";
    result.reason = `Qwen 提取失败：${error instanceof Error ? error.message : "未知错误"}`;
    result.issues?.push({
      type: "qwen_extraction_failed",
      reason: result.reason,
    });
    return result;
  }

  // 检查 Qwen 是否返回有效结果（置信度为 0 表示 JSON 解析失败）
  if (metadata.confidence === 0 && metadata.notes === "Qwen 返回内容无法解析为 JSON") {
    result.status = "issue";
    result.reason = "Qwen 返回内容无法解析为 JSON";
    result.issues?.push({
      type: "qwen_extraction_failed",
      reason: "Qwen 返回内容无法解析为 JSON",
      details: {
        rawResponse: metadata.notes,
      },
    });
    return result;
  }

  if (!metadata.abstractSnippet?.trim() && !metadata.introSnippet?.trim()) {
    result.issues?.push({
      type: "abstract_not_found",
      reason: "Qwen 未能从 PDF 前几页提取摘要或引言片段",
      details: {
        correctedTitle: metadata.correctedTitle,
        confidence: metadata.confidence,
        notes: metadata.notes,
        firstPagesTextLength: firstPagesText.length,
      },
    });
  }

  // 3. 判断是否需要更新标题
  const shouldUpdateTitle =
    metadata.confidence >= 0.7 &&
    normalizeTitle(metadata.correctedTitle) !== normalizeTitle(paper.title);

  if (shouldUpdateTitle) {
    result.correctedTitle = metadata.correctedTitle;
    updatedFields.push("title");
    console.log(
      `[metadata] ${paper.id} 标题更新：${paper.title} -> ${metadata.correctedTitle}`
    );
  }

  // 4. 检查 abstractSnippet 和 introSnippet 是否需要更新
  const shouldUpdateAbstract =
    metadata.abstractSnippet &&
    metadata.abstractSnippet.trim() &&
    (paper.abstractSnippet === undefined ||
      paper.abstractSnippet === "" ||
      paper.abstractSnippet !== metadata.abstractSnippet);

  const shouldUpdateIntro =
    metadata.introSnippet &&
    metadata.introSnippet.trim() &&
    (paper.introSnippet === undefined ||
      paper.introSnippet === "" ||
      paper.introSnippet !== metadata.introSnippet);

  if (shouldUpdateAbstract) {
    updatedFields.push("abstractSnippet");
    console.log(`[metadata] ${paper.id} abstractSnippet 更新`);
  }

  if (shouldUpdateIntro) {
    updatedFields.push("introSnippet");
    console.log(`[metadata] ${paper.id} introSnippet 更新`);
  }

  // 5. 如果 year 缺失或为 0，查询年份
  let newYear: number | undefined;
  let yearSearchIssue: {
    type: string;
    reason: string;
    details?: unknown;
  } | null = null;

  if (!paper.year || paper.year === 0) {
    console.log(`[metadata] ${paper.id} 需要查询年份`);
    const yearResult = await findPublicationYearByTitle({
      title: metadata.correctedTitle,
    });

    if (yearResult.year > 0 && yearResult.confidence >= 0.85) {
      newYear = yearResult.year;
      updatedFields.push("year");
      console.log(
        `[metadata] ${paper.id} 年份查询成功：${newYear} (${yearResult.source})`
      );
    } else {
      console.warn(
        `[metadata] ${paper.id} 年份查询失败：${yearResult.reason}`
      );
      // 记录问题（无论 source 是否为 none，只要没找到高置信度结果就记录）
      yearSearchIssue = {
        type: "year_not_found",
        reason: `未找到高置信度年份匹配：${yearResult.reason}`,
        details: {
          extractedTitle: metadata.correctedTitle,
          searchAttempts: yearResult.searchAttempts || [yearResult.source],
          bestMatchTitle: yearResult.matchedTitle,
          bestMatchConfidence: yearResult.confidence,
        },
      };
      result.issues?.push(yearSearchIssue);
    }
  }

  // 6. 判断是否有 enriched 所需的核心更新（标题 + 摘要/引言）
  const hasCoreEnrichment =
    shouldUpdateTitle || shouldUpdateAbstract || shouldUpdateIntro;

  // 只有核心内容更新才能标记为 enriched
  // 仅年份更新不能标记为 enriched
  if (hasCoreEnrichment) {
    result.status = "updated";
    result.newYear = newYear;
    result.updatedFields = updatedFields;
    result.reason = buildUpdateReason(updatedFields);

    // 在内存中更新 paper 对象
    if (shouldUpdateTitle && result.correctedTitle) {
      paper.title = result.correctedTitle;
    }
    if (shouldUpdateAbstract && metadata.abstractSnippet) {
      paper.abstractSnippet = metadata.abstractSnippet;
    }
    if (shouldUpdateIntro && metadata.introSnippet) {
      paper.introSnippet = metadata.introSnippet;
    }
    if (newYear !== undefined && newYear > 0) {
      paper.year = newYear;
    }
    // 更新 metadata 状态为 enriched
    paper.metadataStatus = "enriched";
    paper.metadataSource = "pdf_first_pages_qwen";
    paper.metadataUpdatedAt = new Date().toISOString();
    updatedFields.push("metadataStatus", "metadataSource", "metadataUpdatedAt");
  } else if (newYear !== undefined && newYear > 0) {
    // 仅年份更新，保持 pending_enrich 状态
    result.status = "updated";
    result.newYear = newYear;
    result.updatedFields = ["year"];
    result.reason = "年份已更新（但摘要/引言缺失）";

    paper.year = newYear;
    // 不更新 metadataStatus，保持 pending_enrich
    console.log(`[metadata] ${paper.id} 仅年份更新，保持 pending_enrich 状态`);
  } else {
    result.status = "skipped";
    result.reason = "无需更新（元数据已存在或 Qwen 未提取到有效内容）";
  }

  // 7. 如果有 issue（如年份未找到），标记为 issue 状态
  if (result.issues && result.issues.length > 0 && result.status !== "updated") {
    result.status = "issue";
  }

  return result;
}

/**
 * 构建更新原因说明
 */
function buildUpdateReason(updatedFields: string[]): string {
  const fieldNames: Record<string, string> = {
    title: "标题",
    year: "年份",
    abstractSnippet: "摘要片段",
    introSnippet: "引言片段",
    metadataStatus: "元数据状态",
    metadataSource: "元数据来源",
    metadataUpdatedAt: "元数据更新时间",
  };

  const chineseFields = updatedFields
    .filter((f) => fieldNames[f])
    .map((f) => fieldNames[f])
    .join("、");

  return `${chineseFields} 已更新`;
}

/**
 * 归一化标题用于比较
 */
function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 记录元数据问题到日志
 */
async function logMetadataIssue(
  paper: PapersJsonEntry,
  result: PaperEnrichResult
): Promise<void> {
  try {
    // 确保 logs 目录存在
    const logsDir = path.dirname(METADATA_ISSUES_LOG_PATH);
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }

    const logEntry = {
      timestamp: new Date().toISOString(),
      paperId: paper.id,
      file: paper.file,
      oldTitle: paper.title,
      oldYear: paper.year || 0,
      status: result.status,
      reason: result.reason,
      correctedTitle: result.correctedTitle,
      newYear: result.newYear,
      updatedFields: result.updatedFields ?? [],
      issues: result.issues ?? [],
    };

    const line = JSON.stringify(logEntry) + "\n";
    fs.appendFileSync(METADATA_ISSUES_LOG_PATH, line, "utf-8");
  } catch (error) {
    console.error("[metadata] 写入问题日志失败:", error);
  }
}

import type { Paper } from "@/types/paper";
import { loadPaperSectionsFromCache } from "@/lib/paperSections";

export type LocalPaperMetadata = {
  id: string;
  file: string;
  title: string;
  year?: number;
  abstractSnippet?: string;
  introSnippet?: string;
  metadataStatus?: string;
  metadataSource?: string;
};

type SearchParams = {
  keywords: string;
  detailDescription?: string;
  startYear?: string;
  endYear?: string;
  maxResults?: number;
};

const KEYWORDS_PLUS_3 = ["deepfake", "forgery"];
const KEYWORDS_PLUS_2 = ["detection", "frequency", "spatial", "generalization", "transformer"];
const KEYWORDS_PLUS_1 = ["face"];

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function extractYearFromTitle(title: string): number {
  const match = title.match(/\b(20\d{2}|19\d{2})\b/);
  if (match) {
    return Number.parseInt(match[1], 10);
  }
  return 0;
}

function extractKeywords(query: string): string[] {
  const cleaned = cleanText(query);
  if (!cleaned) return [];

  // 拆分关键词：支持逗号、空格分隔
  const parts = cleaned.split(/[\s,]+/).filter(Boolean);
  return parts.map(p => p.toLowerCase());
}

function calculateScore(title: string, keywords: string[]): number {
  const lowerTitle = title.toLowerCase();
  let score = 0;

  // 完整关键词短语命中：+5（检查原始 query 中的短语）
  const originalQuery = keywords.join(" ");
  if (originalQuery && lowerTitle.includes(originalQuery.toLowerCase())) {
    score += 5;
  }

  // 单个关键词命中：每个 +2
  for (const keyword of keywords) {
    if (lowerTitle.includes(keyword)) {
      score += 2;
    }
  }

  // 特定关键词加分：只有当用户输入的关键词包含这些词时才加分
  for (const kw of KEYWORDS_PLUS_3) {
    if (keywords.includes(kw) && lowerTitle.includes(kw)) {
      score += 3;
    }
  }

  for (const kw of KEYWORDS_PLUS_2) {
    if (keywords.includes(kw) && lowerTitle.includes(kw)) {
      score += 2;
    }
  }

  for (const kw of KEYWORDS_PLUS_1) {
    if (keywords.includes(kw) && lowerTitle.includes(kw)) {
      score += 1;
    }
  }

  return score;
}

function buildRelevanceReason(title: string, score: number): string {
  const lowerTitle = title.toLowerCase();

  if (score >= 5) {
    if (lowerTitle.includes("deepfake")) {
      return "标题直接包含 deepfake，与检索主题高度相关。";
    }
    if (lowerTitle.includes("forgery")) {
      return "标题直接包含 forgery，与检索主题高度相关。";
    }
    return "标题命中多个关键词，推荐作为强相关文献。";
  }

  return "标题与检索关键词部分匹配，可作为扩展阅读。";
}

function buildSupportedClaim(title: string): string {
  const lowerTitle = title.toLowerCase();

  if (lowerTitle.includes("frequency") || lowerTitle.includes("spatial")) {
    return "该论文可用于支撑频域或空间域特征分析的相关论述。";
  }
  if (lowerTitle.includes("generalization") || lowerTitle.includes("robust")) {
    return "该论文可用于支撑模型泛化能力或鲁棒性的相关论述。";
  }
  if (lowerTitle.includes("transformer") || lowerTitle.includes("vision transformer")) {
    return "该论文可用于支撑 Transformer 架构在深度伪造检测中应用的相关论述。";
  }
  if (lowerTitle.includes("deepfake") || lowerTitle.includes("forgery")) {
    return "该论文可作为深度伪造检测方向的本地参考文献。";
  }

  return "该论文可作为当前关键词方向的本地参考文献。";
}

function paperToFullPaper(
  metadata: LocalPaperMetadata,
  score: number,
): Paper {
  const year = metadata.year ?? extractYearFromTitle(metadata.title);
  const encodedFile = encodeURIComponent(metadata.file);
  const pdfPath = `/paper/${encodedFile}`;

  // 使用 abstractSnippet 作为摘要，如果没有则使用占位文案
  const abstract = metadata.abstractSnippet && metadata.abstractSnippet.trim()
    ? metadata.abstractSnippet
    : "Local PDF file. Abstract extraction is not enabled in this version.";

  // 尝试加载局部章节片段缓存
  const sectionsCache = loadPaperSectionsFromCache(metadata.id);
  const sectionSnippets = sectionsCache ? {
    methodSnippet: sectionsCache.sections.methodSnippet || undefined,
    experimentSnippet: sectionsCache.sections.experimentSnippet || undefined,
    datasetSnippet: sectionsCache.sections.datasetSnippet || undefined,
    ablationSnippet: sectionsCache.sections.ablationSnippet || undefined,
    generalizationSnippet: sectionsCache.sections.generalizationSnippet || undefined,
    spatialFrequencySnippet: sectionsCache.sections.spatialFrequencySnippet || undefined,
  } : undefined;

  return {
    id: metadata.id,
    title: metadata.title,
    authors: "Unknown Authors",
    year,
    arxivLink: pdfPath,
    label: score >= 5 ? "strong" : "extended",
    abstract,
    abstractSnippet: metadata.abstractSnippet,
    introSnippet: metadata.introSnippet,
    relevanceReason: buildRelevanceReason(metadata.title, score),
    reviewCategory: "本地论文标题检索结果",
    supportedClaim: buildSupportedClaim(metadata.title),
    citation: `Unknown Authors. (${year || "Unknown Year"}). ${metadata.title}. Local PDF.`,
    metadataStatus: metadata.metadataStatus as "enriched" | "pending" | undefined,
    metadataSource: metadata.metadataSource,
    sectionSnippets,
    sectionsStatus: sectionsCache ? sectionsCache.extractionStatus : undefined,
  };
}

export async function searchLocalPapers(params: SearchParams): Promise<Paper[]> {
  const maxResults = params.maxResults ?? 20;

  // 合并 keywords 和 detailDescription 进行检索
  const fullQuery = [params.keywords, params.detailDescription || ""]
    .filter(Boolean)
    .join(" ");

  const keywords = extractKeywords(fullQuery);

  console.log("[localPapers] ===== searchLocalPapers start =====");
  console.log("[localPapers] fullQuery:", fullQuery);
  console.log("[localPapers] extracted keywords:", keywords);

  if (keywords.length === 0) {
    console.log("[localPapers] no keywords, return []");
    return [];
  }

  // 读取 papers.json
  let metadataList: LocalPaperMetadata[] = [];

  try {
    const fs = await import("fs");
    const path = await import("path");

    const papersPath = path.join(process.cwd(), "public", "paper", "papers.json");
    console.log("[localPapers] reading papers.json from:", papersPath);

    const content = fs.readFileSync(papersPath, "utf-8");
    metadataList = JSON.parse(content) as LocalPaperMetadata[];

    console.log("[localPapers] successfully read papers.json");
    console.log("[localPapers] metadata count:", metadataList.length);
    if (metadataList.length > 0) {
      const first = metadataList[0];
      console.log("[localPapers] first metadata:", { id: first.id, file: first.file, title: first.title });
    }
  } catch (error) {
    console.error("[localPapers] failed to read papers.json:", error);
    return [];
  }

  if (!Array.isArray(metadataList) || metadataList.length === 0) {
    console.log("[localPapers] metadataList is empty or not array, return []");
    return [];
  }

  // 计算每篇论文的分数
  const scoredPapers: { metadata: LocalPaperMetadata; score: number }[] = [];

  console.log("[localPapers] calculating scores for each paper:");
  for (const metadata of metadataList) {
    const score = calculateScore(metadata.title, keywords);
    console.log(`[localPapers]   title: "${metadata.title}" => score: ${score}`);
    if (score > 0) {
      scoredPapers.push({ metadata, score });
    }
  }

  console.log("[localPapers] scoredPapers count:", scoredPapers.length);

  // 按分数从高到低排序
  scoredPapers.sort((a, b) => b.score - a.score);

  // 排除 partial_enriched 论文 (P021, P044, P048, P049)
  const EXCLUDED_IDS = ["P021", "P044", "P048", "P049"];

  // 年份过滤
  const startYear = params.startYear ? Number.parseInt(params.startYear, 10) : null;
  const endYear = params.endYear ? Number.parseInt(params.endYear, 10) : null;

  const filteredPapers = scoredPapers.filter(({ metadata }) => {
    // 排除 partial_enriched 论文
    if (EXCLUDED_IDS.includes(metadata.id)) {
      return false;
    }

    const year = metadata.year ?? extractYearFromTitle(metadata.title);
    if (year === 0) return true; // 无法提取年份的保留

    if (startYear !== null && !Number.isNaN(startYear) && year < startYear) {
      return false;
    }
    if (endYear !== null && !Number.isNaN(endYear) && year > endYear) {
      return false;
    }
    return true;
  });

  console.log("[localPapers] filteredPapers count:", filteredPapers.length);

  // 截取 maxResults
  const limitedPapers = filteredPapers.slice(0, maxResults);

  console.log("[localPapers] final papers count:", limitedPapers.length);
  console.log("[localPapers] ===== searchLocalPapers end =====");

  // 转换为 Paper 类型
  return limitedPapers.map(({ metadata, score }) => paperToFullPaper(metadata, score));
}

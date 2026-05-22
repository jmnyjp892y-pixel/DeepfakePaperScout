/**
 * 论文局部章节片段提取模块
 *
 * 从 PDF 全文中提取与特定类型相关的文本片段：
 * - method：方法 / 模型 / 架构
 * - experiment：实验 / 评估 / 结果
 * - dataset：数据集
 * - ablation：消融实验
 * - generalization：泛化 / 跨数据集 / 跨域
 * - spatialFrequency：空间域 / 频域 / 空间 - 频域
 */

export interface PaperSections {
  id: string;
  title: string;
  file: string;
  extractedAt: string;
  extractionStatus: "extracted" | "partial" | "not_found";
  matchedKeywords: string[];
  sections: {
    methodSnippet: string;
    experimentSnippet: string;
    datasetSnippet: string;
    ablationSnippet: string;
    generalizationSnippet: string;
    spatialFrequencySnippet: string;
  };
}

export interface ExtractRelevantSectionsFromTextResult {
  methodSnippet: string;
  experimentSnippet: string;
  datasetSnippet: string;
  ablationSnippet: string;
  generalizationSnippet: string;
  spatialFrequencySnippet: string;
  matchedKeywords: string[];
  extractionStatus: "extracted" | "partial" | "not_found";
}

/**
 * 关键词定义
 */
const SECTION_KEYWORDS: Record<string, string[]> = {
  method: [
    "method",
    "methodology",
    "approach",
    "framework",
    "architecture",
    "network",
    "proposed",
    "model",
    "our method",
    "we propose",
  ],
  experiment: [
    "experiment",
    "experiments",
    "evaluation",
    "results",
    "benchmark",
    "comparison",
    "performance",
    "experimental results",
    "evaluated on",
  ],
  dataset: [
    "dataset",
    "datasets",
    "FaceForensics++",
    "Celeb-DF",
    "DFDC",
    "WildDeepfake",
    "DeeperForensics",
    "UADFV",
    "DFFD",
    "FF++",
  ],
  ablation: [
    "ablation",
    "ablation study",
    "component analysis",
    "module analysis",
    "contribution of",
  ],
  generalization: [
    "generalization",
    "generalisation",
    "cross-dataset",
    "cross dataset",
    "cross-domain",
    "unseen",
    "transfer",
    "domain adaptation",
  ],
  spatialFrequency: [
    "spatial",
    "frequency",
    "spectral",
    "spectrum",
    "Fourier",
    "DCT",
    "wavelet",
    "curvelet",
    "high-frequency",
    "low-frequency",
    "fusion",
    "freq",
    "DFT",
    "FFT",
  ],
};

/**
 * 从 PDF 文本中提取相关章节片段
 *
 * @param params.paperId - 论文 ID
 * @param params.title - 论文标题
 * @param params.text - PDF 全文文本
 * @returns 提取的片段和状态
 */
export function extractRelevantSectionsFromText(params: {
  paperId: string;
  title: string;
  text: string;
}): ExtractRelevantSectionsFromTextResult {
  const { text } = params;

  const result: ExtractRelevantSectionsFromTextResult = {
    methodSnippet: "",
    experimentSnippet: "",
    datasetSnippet: "",
    ablationSnippet: "",
    generalizationSnippet: "",
    spatialFrequencySnippet: "",
    matchedKeywords: [],
    extractionStatus: "not_found",
  };

  if (!text || !text.trim()) {
    return result;
  }

  const allSnippets: string[] = [];
  const matchedKeywordsSet = new Set<string>();

  // 对每个类别提取片段
  for (const [sectionType, keywords] of Object.entries(SECTION_KEYWORDS)) {
    const snippets = extractSnippetsForSection(text, keywords);

    // 合并该类别的所有片段（最多 2 个）
    const combinedSnippet = snippets.join("\n\n");

    if (combinedSnippet.trim()) {
      // @ts-expect-error - 动态字段访问
      result[sectionType + "Snippet"] = combinedSnippet;
      allSnippets.push(combinedSnippet);

      // 记录匹配的关键词
      for (const keyword of keywords) {
        if (text.toLowerCase().includes(keyword.toLowerCase())) {
          matchedKeywordsSet.add(keyword);
        }
      }
    }
  }

  result.matchedKeywords = Array.from(matchedKeywordsSet);

  // 判断提取状态
  const nonEmptyCount = allSnippets.filter((s) => s.trim()).length;
  if (nonEmptyCount >= 3) {
    result.extractionStatus = "extracted";
  } else if (nonEmptyCount >= 1) {
    result.extractionStatus = "partial";
  } else {
    result.extractionStatus = "not_found";
  }

  return result;
}

/**
 * 为特定类别提取片段
 *
 * @param text - 全文文本
 * @param keywords - 该类别的关键词列表
 * @param sectionType - 类别名称
 * @returns 片段数组（最多 2 个）
 */
function extractSnippetsForSection(
  text: string,
  keywords: string[]
): string[] {
  const snippets: string[] = [];
  const usedPositions = new Set<number>();

  // 按关键词优先级排序（具体关键词优先）
  const sortedKeywords = [...keywords].sort((a, b) => b.length - a.length);

  for (const keyword of sortedKeywords) {
    if (snippets.length >= 2) break; // 每类最多 2 个片段

    const lowerText = text.toLowerCase();
    const lowerKeyword = keyword.toLowerCase();

    let startIndex = 0;
    while (snippets.length < 2) {
      const position = lowerText.indexOf(lowerKeyword, startIndex);
      if (position < 0) break;

      // 检查该位置是否已被使用（避免重复）
      if (isPositionTooClose(position, usedPositions)) {
        startIndex = position + keyword.length;
        continue;
      }

      // 截取关键词前后约 800-1200 字符
      const snippetStart = Math.max(0, position - 400);
      const snippetEnd = Math.min(text.length, position + keyword.length + 800);

      let snippet = text.slice(snippetStart, snippetEnd);

      // 清理片段：去掉首尾多余空白
      snippet = snippet.trim();

      // 确保片段在句子边界处截断
      if (snippetEnd < text.length && !snippet.endsWith(".")) {
        const lastPeriod = snippet.lastIndexOf(".");
        if (lastPeriod > snippet.length * 0.5) {
          snippet = snippet.slice(0, lastPeriod + 1);
        }
      }

      if (snippet.length > 200) {
        snippets.push(snippet);
        usedPositions.add(position);
      }

      startIndex = position + keyword.length;
    }
  }

  // 去重相似片段
  return deduplicateSnippets(snippets);
}

/**
 * 检查位置是否太接近已使用的位置
 */
function isPositionTooClose(
  position: number,
  usedPositions: Set<number>,
  threshold: number = 500
): boolean {
  for (const used of usedPositions) {
    if (Math.abs(position - used) < threshold) {
      return true;
    }
  }
  return false;
}

/**
 * 去重相似片段
 */
function deduplicateSnippets(snippets: string[]): string[] {
  if (snippets.length <= 1) return snippets;

  const unique: string[] = [];
  for (const snippet of snippets) {
    const isDuplicate = unique.some(
      (existing) => calculateTextSimilarity(existing, snippet) > 0.7
    );
    if (!isDuplicate) {
      unique.push(snippet);
    }
  }

  return unique;
}

/**
 * 计算两个文本的简单相似度（基于字符重叠）
 */
function calculateTextSimilarity(text1: string, text2: string): number {
  const set1 = new Set(text1.toLowerCase().split(/\s+/));
  const set2 = new Set(text2.toLowerCase().split(/\s+/));

  const intersection = new Set([...set1].filter((word) => set2.has(word)));
  const union = new Set([...set1, ...set2]);

  if (union.size === 0) return 0;

  return intersection.size / union.size;
}

/**
 * 保存论文片段到缓存文件
 *
 * @param paperId - 论文 ID
 * @param sections - 提取的片段数据
 */
import * as fs from "fs";
import * as path from "path";

const SECTIONS_CACHE_DIR = path.join(process.cwd(), "data", "paper-sections");

export function savePaperSectionsToCache(
  paperId: string,
  title: string,
  file: string,
  sectionsResult: ExtractRelevantSectionsFromTextResult
): string {
  // 确保目录存在
  if (!fs.existsSync(SECTIONS_CACHE_DIR)) {
    fs.mkdirSync(SECTIONS_CACHE_DIR, { recursive: true });
  }

  const cacheFile = path.join(SECTIONS_CACHE_DIR, `${paperId}.sections.json`);

  const cacheData: PaperSections = {
    id: paperId,
    title,
    file,
    extractedAt: new Date().toISOString(),
    extractionStatus: sectionsResult.extractionStatus,
    matchedKeywords: sectionsResult.matchedKeywords,
    sections: {
      methodSnippet: sectionsResult.methodSnippet,
      experimentSnippet: sectionsResult.experimentSnippet,
      datasetSnippet: sectionsResult.datasetSnippet,
      ablationSnippet: sectionsResult.ablationSnippet,
      generalizationSnippet: sectionsResult.generalizationSnippet,
      spatialFrequencySnippet: sectionsResult.spatialFrequencySnippet,
    },
  };

  fs.writeFileSync(cacheFile, JSON.stringify(cacheData, null, 2), "utf-8");

  return cacheFile;
}

/**
 * 从缓存文件加载论文片段
 *
 * @param paperId - 论文 ID
 * @returns 片段数据，如果不存在则返回 null
 */
export function loadPaperSectionsFromCache(
  paperId: string
): PaperSections | null {
  const cacheFile = path.join(SECTIONS_CACHE_DIR, `${paperId}.sections.json`);

  if (!fs.existsSync(cacheFile)) {
    return null;
  }

  try {
    const content = fs.readFileSync(cacheFile, "utf-8");
    return JSON.parse(content) as PaperSections;
  } catch (error) {
    console.error(`[sections] 加载片段缓存失败 ${paperId}:`, error);
    return null;
  }
}

/**
 * 检查论文是否有片段缓存
 */
export function hasPaperSectionsCache(paperId: string): boolean {
  const cacheFile = path.join(SECTIONS_CACHE_DIR, `${paperId}.sections.json`);
  return fs.existsSync(cacheFile);
}

/**
 * 记录片段提取问题到日志
 */
const SECTION_EXTRACTION_ISSUES_LOG_PATH = path.join(
  process.cwd(),
  "logs",
  "section-extraction-issues.jsonl"
);

export interface SectionExtractionIssue {
  status: string;
  matchedKeywords: string[];
  reason: string;
}

export async function logSectionExtractionIssue(
  paper: { id: string; file: string; title: string },
  result: SectionExtractionIssue
): Promise<void> {
  try {
    // 确保 logs 目录存在
    const logsDir = path.dirname(SECTION_EXTRACTION_ISSUES_LOG_PATH);
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }

    const logEntry = {
      timestamp: new Date().toISOString(),
      paperId: paper.id,
      file: paper.file,
      title: paper.title,
      status: result.status,
      matchedKeywords: result.matchedKeywords,
      reason: result.reason,
    };

    const line = JSON.stringify(logEntry) + "\n";
    fs.appendFileSync(SECTION_EXTRACTION_ISSUES_LOG_PATH, line, "utf-8");
  } catch (error) {
    console.error("[sections] 写入问题日志失败:", error);
  }
}

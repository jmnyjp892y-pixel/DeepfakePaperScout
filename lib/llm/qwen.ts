/**
 * Qwen / DashScope OpenAI-compatible API 调用模块
 * 用于论文相关性判断和元数据提取
 */

const QWEN_BASE_URL =
  process.env.QWEN_BASE_URL ??
  "https://dashscope.aliyuncs.com/compatible-mode/v1";

const QWEN_MODEL = process.env.QWEN_MODEL ?? "qwen-plus";

const API_KEY = process.env.DASHSCOPE_API_KEY;

// AI 单次分析论文数量上限
const AI_ANALYSIS_LIMIT = 10;

// 超时控制（毫秒），默认 120 秒，可通过环境变量覆盖
const QWEN_TIMEOUT_MS = parseInt(
  process.env.QWEN_TIMEOUT_MS ?? process.env.QWEN_TIMEOUT_MS ?? "120000",
  10
) || 120000;

const ABSTRACT_MAX_LENGTH = 1000;
const INTRO_MAX_LENGTH = 600;
const SECTION_MAX_LENGTH = 500;

export interface PaperRelevanceInput {
  id: string;
  title: string;
}

export interface PaperWithSnippets {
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
}

export interface AbstractRelevanceAnalysis {
  userNeed: string;
  abstractSummary: string;
  matchPoints: string;
  limitations: string;
  finalLabelReason: string;
}

export interface SectionRelevanceAnalysis {
  userNeed: string;
  evidenceLevel:
    | "method"
    | "experiment"
    | "dataset"
    | "ablation"
    | "generalization"
    | "spatialFrequency"
    | "mixed"
    | "not_found"
    | "fallback";
  matchedSections: string[];
  evidenceSummary: string;
  matchPoints: string;
  limitations: string;
  finalDecision: string;
}

export interface PaperSynthesisInput {
  id: string;
  title: string;
  year: number;
  label: string;
  relevanceReason: string;
  reviewCategory: string;
  supportedClaim: string;
  abstractRelevanceAnalysis?: {
    userNeed: string;
    abstractSummary: string;
    matchPoints: string;
    limitations: string;
    finalLabelReason: string;
  };
  sectionRelevanceAnalysis?: {
    userNeed: string;
    evidenceLevel: string;
    matchedSections: string[];
    evidenceSummary: string;
    matchPoints: string;
    limitations: string;
    finalDecision: string;
  };
}

export interface PaperComparisonItem {
  id: string;
  title: string;
  methodType: string;
  spatialEvidence: string;
  frequencyEvidence: string;
  fusionEvidence: string;
  experimentEvidence: string;
  datasetEvidence: string;
  generalizationEvidence: string;
  limitation: string;
  recommendation: "strong" | "extended" | "not_recommended";
}

export interface ReviewOutlineItem {
  sectionTitle: string;
  sectionGoal: string;
  paperIds: string[];
  keyArgument: string;
  writingSuggestion: string;
}

export interface PaperSynthesis {
  overallSummary: string;
  researchDirections: {
    name: string;
    summary: string;
    paperIds: string[];
  }[];
  priorityReadingList: {
    id: string;
    title: string;
    priority: number;
    reason: string;
  }[];
  limitations: string;
  nextSteps: string;
  comparisonMatrix?: PaperComparisonItem[];
  reviewOutline?: ReviewOutlineItem[];
}

export interface PaperRelevanceResult {
  id: string;
  label: "strong" | "extended" | "not_recommended";
  relevanceScore: number;
  relevanceReason: string;
  reviewCategory: string;
  supportedClaim: string;
  abstractRelevanceAnalysis: AbstractRelevanceAnalysis;
  sectionRelevanceAnalysis: SectionRelevanceAnalysis;
}

export interface QwenRelevanceResponse {
  results: PaperRelevanceResult[];
  source: "qwen" | "qwen_partial_fallback" | "local-title-fallback";
  shouldFallbackToLocal?: boolean;
  message?: string;
}

export interface PaperMetadataExtractionResult {
  correctedTitle: string;
  abstractSnippet: string;
  introSnippet: string;
  confidence: number;
  notes: string;
}

function truncateText(value: string | undefined, maxLength: number): string {
  if (!value) return "";
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}...` : cleaned;
}

function normalizeLabel(value: unknown): "strong" | "extended" | "not_recommended" {
  return value === "strong" || value === "extended" || value === "not_recommended"
    ? value
    : "extended";
}

function normalizeNumber(value: unknown, fallback = 60): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.min(100, Math.round(value)));
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.min(100, Math.round(parsed)));
    }
  }
  return fallback;
}

function normalizeString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function defaultAbstractAnalysis(label: string, message = "AI 摘要级相关性分析暂不可用。"):
  AbstractRelevanceAnalysis {
  return {
    userNeed: "",
    abstractSummary: message,
    matchPoints: "",
    limitations: "AI 摘要级分析暂不可用，当前只能基于标题/本地字段判断，尚无法确认论文是否在摘要中覆盖用户关注的具体方法、实验和数据集证据。",
    finalLabelReason: label,
  };
}

function defaultSectionAnalysis(message = "AI 局部章节证据分析暂不可用。"):
  SectionRelevanceAnalysis {
  return {
    userNeed: "",
    evidenceLevel: "fallback",
    matchedSections: [],
    evidenceSummary: message,
    matchPoints: "",
    limitations: "AI 局部章节证据分析暂不可用，当前尚未基于方法、实验、数据集、消融和泛化片段验证该论文与用户诉求的精确匹配程度。",
    finalDecision: "fallback",
  };
}

function normalizeAbstractAnalysis(value: unknown, label: string): AbstractRelevanceAnalysis {
  if (typeof value !== "object" || value === null) {
    return defaultAbstractAnalysis(label);
  }
  const item = value as Record<string, unknown>;
  return {
    userNeed: normalizeString(item.userNeed),
    abstractSummary: normalizeString(item.abstractSummary),
    matchPoints: normalizeString(item.matchPoints ?? item.matchedPoints),
    limitations: normalizeString(item.limitations ?? item.missingPoints),
    finalLabelReason: normalizeString(item.finalLabelReason ?? item.finalLabel, label),
  };
}

function normalizeSectionAnalysis(value: unknown): SectionRelevanceAnalysis {
  if (typeof value !== "object" || value === null) {
    return defaultSectionAnalysis();
  }
  const item = value as Record<string, unknown>;
  const evidenceLevel = normalizeString(item.evidenceLevel, "not_found") as SectionRelevanceAnalysis["evidenceLevel"];
  return {
    userNeed: normalizeString(item.userNeed),
    evidenceLevel,
    matchedSections: normalizeStringArray(item.matchedSections),
    evidenceSummary: normalizeString(item.evidenceSummary),
    matchPoints: normalizeString(item.matchPoints ?? item.matchedPoints),
    limitations: normalizeString(item.limitations ?? item.missingPoints),
    finalDecision: normalizeString(item.finalDecision),
  };
}

function sanitizePaperForPrompt(paper: PaperWithSnippets): PaperWithSnippets {
  return {
    id: paper.id,
    title: paper.title,
    abstractSnippet: truncateText(paper.abstractSnippet, ABSTRACT_MAX_LENGTH),
    introSnippet: truncateText(paper.introSnippet, INTRO_MAX_LENGTH),
    sectionSnippets: paper.sectionSnippets
      ? {
          methodSnippet: truncateText(paper.sectionSnippets.methodSnippet, SECTION_MAX_LENGTH),
          experimentSnippet: truncateText(paper.sectionSnippets.experimentSnippet, SECTION_MAX_LENGTH),
          datasetSnippet: truncateText(paper.sectionSnippets.datasetSnippet, SECTION_MAX_LENGTH),
          ablationSnippet: truncateText(paper.sectionSnippets.ablationSnippet, SECTION_MAX_LENGTH),
          generalizationSnippet: truncateText(paper.sectionSnippets.generalizationSnippet, SECTION_MAX_LENGTH),
          spatialFrequencySnippet: truncateText(paper.sectionSnippets.spatialFrequencySnippet, SECTION_MAX_LENGTH),
        }
      : undefined,
  };
}

function buildPrompt(
  keywords: string,
  detailDescription: string | undefined,
  abstractText: string | undefined,
  papers: PaperWithSnippets[]
): string {
  const userInputParts: string[] = [];

  if (keywords.trim()) {
    userInputParts.push(`关键词：${keywords.trim()}`);
  }

  if (detailDescription && detailDescription.trim()) {
    userInputParts.push(`细节描述：${detailDescription.trim()}`);
  }

  if (abstractText && abstractText.trim()) {
    userInputParts.push(`研究摘要/问题：${abstractText.trim()}`);
  }

  const userInput = userInputParts.join("\n") || "用户未提供具体关键词和描述";

  const paperList = papers
    .map((p, index) => {
      const sections = p.sectionSnippets;
      const sectionText = sections
        ? [
            sections.methodSnippet ? `方法片段：${sections.methodSnippet}` : "",
            sections.experimentSnippet ? `实验片段：${sections.experimentSnippet}` : "",
            sections.datasetSnippet ? `数据集片段：${sections.datasetSnippet}` : "",
            sections.ablationSnippet ? `消融片段：${sections.ablationSnippet}` : "",
            sections.generalizationSnippet ? `泛化片段：${sections.generalizationSnippet}` : "",
            sections.spatialFrequencySnippet ? `空间/频域片段：${sections.spatialFrequencySnippet}` : "",
          ]
            .filter(Boolean)
            .join("\n   ")
        : "";

      return `${index + 1}. [${p.id}] ${p.title}\n   摘要：${p.abstractSnippet || ""}\n   引言：${p.introSnippet || ""}${sectionText ? `\n   ${sectionText}` : ""}`;
    })
    .join("\n\n");

  return `你是一位论文相关性判断助手。请根据用户需求、论文标题、摘要/引言片段和局部章节片段判断相关性。

重要规则：
1. 只能根据提供的文本判断，不要编造。
2. 必须逐篇返回结果，id 必须与输入一致。
3. 只能返回一个 JSON 数组；不要 markdown；不要 \`\`\`json；不要解释文字；不要在 JSON 前后添加任何内容。
4. 所有字段必须存在；找不到证据时使用空字符串或空数组。
5. label 只能是 strong、extended、not_recommended。

不足点（limitations）字段强约束：
1. abstractRelevanceAnalysis.limitations 必须输出具体内容，不允许为空字符串、"暂未生成"、"无"、"无明显不足"、"未发现不足"、"N/A"、"none"、"no limitation"。
2. sectionRelevanceAnalysis.limitations 同样必须输出具体内容，不允许上述空泛表述。
3. 即使 label 为 strong，也必须指出论文相对用户诉求的边界或待验证点。
4. 不足点应从以下角度选择 1-3 个具体说明：
   - 是否缺少跨数据集泛化验证
   - 是否缺少消融实验
   - 是否没有说明使用的具体频域工具（如 FFT、DCT、Wavelet、Curvelet）
   - 是否只做图像级检测，没有视频级时序验证
   - 是否只关注空间特征，缺少频域、时序或音视频联合证据
   - 是否缺少鲁棒性实验（如压缩、模糊、低清晰度、社交媒体降质）
   - 是否缺少公开代码或复现细节
   - 是否只在少数数据集上验证
   - 是否只支持分类检测，不支持伪造区域定位
   - 是否与用户需求只是部分匹配
5. 不同 label 下的不足点要求：
   - label=strong：写"仍需补充验证的边界"，例如"虽方法与空间 - 频域融合高度相关，但摘要/章节未充分说明跨数据集泛化、消融实验或真实压缩场景下的鲁棒性"
   - label=extended：写"为什么只是扩展阅读而不是强相关"，例如"虽涉及 deepfake detection，但没有明确使用空间 - 频域联合特征，或缺少与用户细分需求直接对应的方法证据"
   - label=not_recommended：写"为什么不推荐"，例如"标题或摘要仅泛泛涉及 detection，未覆盖用户关注的空间域、频域、时序、泛化或局部伪影分析"

用户输入：
${userInput}

候选论文：
${paperList}

每个数组元素必须使用以下结构：
{
  "id": "P001",
  "label": "strong",
  "relevanceScore": 90,
  "relevanceReason": "中文，80字以内",
  "reviewCategory": "中文综述分类，20字以内",
  "supportedClaim": "中文可支撑观点，80字以内",
  "abstractRelevanceAnalysis": {
    "userNeed": "中文概括用户诉求",
    "abstractSummary": "中文概括摘要/引言中的相关内容",
    "matchPoints": "中文说明匹配点",
    "limitations": "中文说明不足点",
    "finalLabelReason": "中文解释最终标签"
  },
  "sectionRelevanceAnalysis": {
    "userNeed": "中文概括用户诉求",
    "evidenceLevel": "method",
    "matchedSections": ["method"],
    "evidenceSummary": "中文总结局部章节证据",
    "matchPoints": "中文说明章节证据匹配点",
    "limitations": "中文说明章节证据不足点",
    "finalDecision": "中文给出最终证据级判断"
  }
}

请对上述 ${papers.length} 篇论文逐一判断，只输出 JSON 数组：`;
}

async function callQwenWithTimeout(
  messages: Array<{ role: string; content: string }>,
  timeoutMs: number
): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (!API_KEY) {
      throw new Error("DASHSCOPE_API_KEY 未配置");
    }

    const response = await fetch(`${QWEN_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: QWEN_MODEL,
        messages,
        temperature: 0.1,
        max_tokens: 6000,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text().catch(() => "未知错误");
      throw new Error(
        `Qwen API 调用失败：${response.status} ${response.statusText} - ${errorText}`
      );
    }

    const data = await response.json();

    if (
      !data.choices ||
      !Array.isArray(data.choices) ||
      data.choices.length === 0
    ) {
      throw new Error("Qwen API 返回空响应");
    }

    const content = data.choices[0]?.message?.content;
    if (!content || typeof content !== "string") {
      throw new Error("Qwen API 返回格式异常");
    }

    return content;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Qwen API 调用超时（${timeoutMs}ms）`);
    }
    throw error;
  }
}

type RobustParseResult =
  | { ok: true; data: unknown; repairMethod: string }
  | { ok: false; data: null; errorMessage: string; rawPreview: string };

function stripCodeFence(content: string): string {
  let cleaned = content.trim();
  const jsonBlockMatch = cleaned.match(/```(?:json|JSON)?\s*([\s\S]*?)\s*```/);
  if (jsonBlockMatch) {
    cleaned = jsonBlockMatch[1].trim();
  }
  return cleaned;
}

function removeTrailingCommas(content: string): string {
  return content.replace(/,\s*([}\]])/g, "$1");
}

function robustParseJson(raw: string): RobustParseResult {
  const variants: Array<{ method: string; value: string }> = [];
  const cleaned = stripCodeFence(raw);
  variants.push({ method: "direct", value: cleaned });

  const objectStart = cleaned.indexOf("{");
  const objectEnd = cleaned.lastIndexOf("}");
  if (objectStart >= 0 && objectEnd > objectStart) {
    variants.push({ method: "object_slice", value: cleaned.slice(objectStart, objectEnd + 1) });
  }

  const arrayStart = cleaned.indexOf("[");
  const arrayEnd = cleaned.lastIndexOf("]");
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    variants.push({ method: "array_slice", value: cleaned.slice(arrayStart, arrayEnd + 1) });
  }

  for (const variant of variants) {
    try {
      return { ok: true, data: JSON.parse(variant.value), repairMethod: variant.method };
    } catch {
      try {
        return {
          ok: true,
          data: JSON.parse(removeTrailingCommas(variant.value).replace(/[“”]/g, '"').replace(/[‘’]/g, "'")),
          repairMethod: `${variant.method}_light_repair`,
        };
      } catch {
        // continue
      }
    }
  }

  return {
    ok: false,
    data: null,
    errorMessage: "Qwen 返回内容无法解析为 JSON",
    rawPreview: raw.slice(0, 2000),
  };
}

async function logQwenJsonParseFailure(params: {
  api: string;
  batchIds: string[];
  raw: string;
  errorMessage: string;
}) {
  try {
    const fs = await import("fs/promises");
    const path = await import("path");
    const logDir = path.join(process.cwd(), "logs");
    await fs.mkdir(logDir, { recursive: true });
    await fs.appendFile(
      path.join(logDir, "qwen-json-parse-failures.jsonl"),
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        api: params.api,
        batchIds: params.batchIds,
        rawLength: params.raw.length,
        rawPreview: params.raw.slice(0, 2000),
        errorMessage: params.errorMessage,
      })}\n`,
      "utf8"
    );
  } catch (error) {
    console.warn("[qwen] 写入 JSON 解析失败日志失败:", error);
  }
}

function parseQwenResponse(
  content: string,
  paperIds: Set<string>
): PaperRelevanceResult[] {
  const parsed = robustParseJson(content);

  if (!parsed.ok) {
    void logQwenJsonParseFailure({
      api: "relevance",
      batchIds: Array.from(paperIds),
      raw: content,
      errorMessage: parsed.errorMessage,
    });
    throw new Error(parsed.errorMessage);
  }

  const rawData = Array.isArray(parsed.data)
    ? parsed.data
    : typeof parsed.data === "object" && parsed.data !== null && Array.isArray((parsed.data as Record<string, unknown>).results)
      ? ((parsed.data as Record<string, unknown>).results as unknown[])
      : null;

  if (!rawData) {
    void logQwenJsonParseFailure({
      api: "relevance",
      batchIds: Array.from(paperIds),
      raw: content,
      errorMessage: "Qwen 返回内容格式异常：不是数组，也不是 { results: [] }",
    });
    throw new Error("Qwen 返回内容格式异常：不是数组");
  }

  const results: PaperRelevanceResult[] = [];

  for (const item of rawData) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const id = record.id;

    if (typeof id !== "string" || !paperIds.has(id)) continue;

    const label = normalizeLabel(record.label);
    const relevanceReason = normalizeString(record.relevanceReason, "AI 已完成相关性判断，但未返回详细推荐理由。");
    const reviewCategory = normalizeString(record.reviewCategory, "深度伪造检测方法");
    const supportedClaim = normalizeString(record.supportedClaim, "该论文可作为深度伪造检测方向的参考文献。");

    results.push({
      id,
      label,
      relevanceScore: normalizeNumber(record.relevanceScore, label === "strong" ? 85 : 60),
      relevanceReason,
      reviewCategory,
      supportedClaim,
      abstractRelevanceAnalysis: normalizeAbstractAnalysis(record.abstractRelevanceAnalysis, label),
      sectionRelevanceAnalysis: normalizeSectionAnalysis(record.sectionRelevanceAnalysis),
    });
  }

  return results;
}

/**
 * 使用 Qwen 大模型分析论文相关性。调用方负责分批，这里只分析传入的当前批次。
 */
export async function analyzePaperRelevanceWithQwen(params: {
  keywords: string;
  detailDescription?: string;
  abstractText?: string;
  papers: PaperWithSnippets[];
}): Promise<PaperRelevanceResult[]> {
  const { keywords, detailDescription, abstractText, papers } = params;

  if (!API_KEY) {
    throw new Error("DASHSCOPE_API_KEY 未配置");
  }

  const limitedPapers = papers.map(sanitizePaperForPrompt);

  if (limitedPapers.length === 0) {
    return [];
  }

  const paperIds = new Set(limitedPapers.map((p) => p.id));

  const messages = [
    {
      role: "system",
      content:
        "你是一位专业的论文相关性判断助手。你必须严格根据用户需求、标题、摘要/引言和局部章节片段判断相关性。你只能返回 JSON，不要输出 markdown 或解释文字。",
    },
    {
      role: "user",
      content: buildPrompt(
        keywords,
        detailDescription,
        abstractText,
        limitedPapers
      ),
    },
  ];

  console.log("[qwen] 开始调用 Qwen API...");
  console.log("[qwen] 论文数量:", limitedPapers.length);
  console.log("[qwen] 模型:", QWEN_MODEL);
  console.log("[qwen] 超时时间(ms):", QWEN_TIMEOUT_MS);
  console.log("[qwen] 关键词:", keywords);

  const content = await callQwenWithTimeout(messages, QWEN_TIMEOUT_MS);

  console.log("[qwen] Qwen 返回内容长度:", content.length);

  const results = parseQwenResponse(content, paperIds);

  console.log("[qwen] 解析成功，结果数量:", results.length);

  const resultIds = new Set(results.map((r) => r.id));
  const missingIds = limitedPapers
    .map((p) => p.id)
    .filter((id) => !resultIds.has(id));

  if (missingIds.length > 0) {
    console.warn("[qwen] 以下论文未被覆盖:", missingIds);
  }

  return results;
}

/**
 * 检查 Qwen API 是否可用
 */
export function isQwenAvailable(): boolean {
  return !!API_KEY;
}

function buildMetadataExtractionPrompt(
  existingTitle: string,
  firstPagesText: string
): string {
  return `你是论文元数据提取助手。你的任务是从 PDF 前几页文本中提取论文的元数据信息。

## 现有信息

论文现有标题（可能不完整或有误）：${existingTitle || "(未知)"}

## PDF 前几页文本

\`\`\`
${firstPagesText}
\`\`\`

## 提取任务

请从上述文本中提取以下信息：

1. **correctedTitle**: 论文的真实标题
   - 从文本中找到最可能的论文标题
   - 通常出现在第一页顶部或摘要上方
   - 如果不确定，保持原有标题
   - 如果现有标题看起来完整正确，可以保持不变

2. **abstractSnippet**: 摘要片段
   - 提取摘要部分的核心内容（前 2-3 句）
   - 如果找不到摘要，返回空字符串 ""
   - 不要编造摘要内容

3. **introSnippet**: 引言片段
   - 提取 Introduction 或引言部分的开头一小段（1-2 句）
   - 如果找不到引言，返回空字符串 ""

4. **confidence**: 置信度（0-1）
   - 1.0: 非常确定提取的标题正确
   - 0.7-0.9: 较确定
   - 0.5-0.6: 一般
   - <0.5: 不确定，标题可能来自文本中的其他位置

5. **notes**: 备注说明
   - 说明提取过程中的任何特殊情况
   - 例如："标题来自第一页顶部"、"未找到明确摘要"等

## 输出要求

1. **输出必须是纯 JSON 对象，不要输出 markdown**
2. 所有字段必须存在
3. correctedTitle 不能为空
4. confidence 为 0-1 之间的数字
5. 所有文字字段使用中文（标题本身可能是英文）

## 输出示例

{
  "correctedTitle": "Spatial-Frequency Collaborative Learning for Deepfake Detection",
  "abstractSnippet": "我们提出了一种空间 - 频域协同学习方法用于深度伪造检测。该方法通过融合空间域和频域特征，提升了检测的泛化能力。",
  "introSnippet": "深度伪造技术的快速发展对内容真实性检测提出了严峻挑战。现有方法主要集中在空间域特征分析...",
  "confidence": 0.95,
  "notes": "标题来自第一页顶部，摘要和引言提取自对应章节"
}

请根据提供的文本提取元数据，输出 JSON 对象（不要输出任何其他内容）：`;
}

function parseMetadataExtractionResponse(
  content: string,
  existingTitle: string
): PaperMetadataExtractionResult {
  let cleanedContent = content.trim();

  const jsonBlockMatch = cleanedContent.match(/```json\s*([\s\S]*?)\s*```/);
  if (jsonBlockMatch) {
    cleanedContent = jsonBlockMatch[1];
  } else {
    const genericBlockMatch = cleanedContent.match(/```\s*([\s\S]*?)\s*```/);
    if (genericBlockMatch) {
      cleanedContent = genericBlockMatch[1];
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanedContent);
  } catch (parseError) {
    console.error("[qwen/metadata] JSON 解析失败:", parseError);
    console.error("[qwen/metadata] 原始内容:", content);
    throw new Error("Qwen 返回内容无法解析为 JSON");
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Qwen 返回内容格式异常：不是对象");
  }

  const result = parsed as Record<string, unknown>;

  let correctedTitle = result.correctedTitle as string | undefined;
  if (!correctedTitle || typeof correctedTitle !== "string") {
    correctedTitle = existingTitle;
  }

  const abstractSnippet =
    typeof result.abstractSnippet === "string" ? result.abstractSnippet : "";

  const introSnippet =
    typeof result.introSnippet === "string" ? result.introSnippet : "";

  let confidence = result.confidence as number | undefined;
  if (typeof confidence !== "number" || confidence < 0 || confidence > 1) {
    confidence = 0.5;
  }

  const notes = typeof result.notes === "string" ? result.notes : "";

  return {
    correctedTitle,
    abstractSnippet,
    introSnippet,
    confidence,
    notes,
  };
}

/**
 * 使用 Qwen 从 PDF 前几页文本提取论文元数据
 */
export async function extractPaperMetadataWithQwen(params: {
  id: string;
  existingTitle: string;
  firstPagesText: string;
}): Promise<PaperMetadataExtractionResult> {
  const { id, existingTitle, firstPagesText } = params;

  if (!API_KEY) {
    throw new Error("DASHSCOPE_API_KEY 未配置");
  }

  const limitedText = firstPagesText.slice(0, 8000);

  const messages = [
    {
      role: "system",
      content:
        "你是一位论文元数据提取助手。你需要从 PDF 前几页文本中提取论文的标题、摘要和引言片段。只根据提供的文本提取信息，不要编造。输出必须是严格 JSON 格式。",
    },
    {
      role: "user",
      content: buildMetadataExtractionPrompt(existingTitle, limitedText),
    },
  ];

  console.log("[qwen/metadata] 开始提取元数据，论文 ID:", id);

  const content = await callQwenWithTimeout(messages, QWEN_TIMEOUT_MS);

  console.log("[qwen/metadata] Qwen 返回内容长度:", content.length);

  const result = parseMetadataExtractionResponse(content, existingTitle);

  console.log("[qwen/metadata] 提取完成:", {
    correctedTitle: result.correctedTitle,
    confidence: result.confidence,
  });

  return result;
}

// ==================== Synthesis Analysis Functions ====================

function buildSynthesisPrompt(
  keywords: string,
  detailDescription: string | undefined,
  abstractText: string | undefined,
  papers: PaperSynthesisInput[]
): string {
  const userInputParts: string[] = [];

  if (keywords.trim()) {
    userInputParts.push(`关键词：${keywords.trim()}`);
  }

  if (detailDescription && detailDescription.trim()) {
    userInputParts.push(`细节描述：${detailDescription.trim()}`);
  }

  if (abstractText && abstractText.trim()) {
    userInputParts.push(`用户研究摘要/问题：${abstractText.trim()}`);
  }

  const userInput =
    userInputParts.join("\n") || "用户未提供具体关键词和描述";

  const paperList = papers
    .map((p, index) => {
      const parts: string[] = [
        `${index + 1}. [${p.id}] ${p.title} (${p.year})`,
      ];

      parts.push(`标签：${p.label === "strong" ? "强相关" : p.label === "extended" ? "扩展阅读" : "不推荐"}`);
      parts.push(`分类：${p.reviewCategory}`);
      parts.push(`推荐理由：${p.relevanceReason}`);
      parts.push(`可支撑观点：${p.supportedClaim}`);

      if (p.abstractRelevanceAnalysis) {
        parts.push(`摘要级分析：${p.abstractRelevanceAnalysis.abstractSummary}`);
      }

      if (p.sectionRelevanceAnalysis) {
        parts.push(`证据级别：${p.sectionRelevanceAnalysis.evidenceLevel}`);
        parts.push(`局部证据：${p.sectionRelevanceAnalysis.evidenceSummary}`);
      }

      return parts.join("\n");
    })
    .join("\n\n");

  return `你是一位学术论文综合分析助手。请根据用户检索条件和提供的论文列表，生成一份"多论文综合分析"报告。

【用户检索条件】
${userInput}

【候选论文列表】
${paperList}

【重要边界】
1. 只能基于提供的论文信息进行分析，不要假装阅读全文。
2. 不要编造论文中没有的内容。
3. 如果某些信息无法从输入中推断，要诚实说明。
4. 输出必须是纯 JSON 对象，不要 markdown，不要解释性前后文。

【输出格式】请生成以下结构的 JSON 对象：
{
  "overallSummary": "中文，不超过 200 字。总结这批论文整体在讲什么，核心研究方向是什么。",
  "researchDirections": [
    {
      "name": "方向名称，不超过 20 字",
      "summary": "中文，不超过 80 字。说明该方向的核心内容。",
      "paperIds": ["相关论文 ID 数组"]
    }
  ],
  "priorityReadingList": [
    {
      "id": "论文 ID",
      "title": "论文标题",
      "priority": 1-5 的数字，1 表示最高优先级",
      "reason": "中文，不超过 80 字。说明为什么优先阅读这篇。"
    }
  ],
  "limitations": "中文，不超过 150 字。说明当前检索结果有什么不足，例如缺少什么方面的论文。",
  "nextSteps": "中文，不超过 150 字。给用户下一步阅读建议，例如建议先读哪几篇，或建议补充检索什么方向。",
  "comparisonMatrix": [
    {
      "id": "论文 ID",
      "title": "论文标题",
      "methodType": "中文，不超过 30 字。总结该方法属于什么类型，如频域分析、空间域分析、融合方法等。",
      "spatialEvidence": "中文，不超过 60 字。空间域相关证据，如空间特征、空间不一致性等。未找到写'未找到明确证据'。",
      "frequencyEvidence": "中文，不超过 60 字。频域相关证据，如 FFT、DCT、小波变换、频谱分析等。未找到写'未找到明确证据'。",
      "fusionEvidence": "中文，不超过 60 字。空频融合相关证据，如多尺度融合、特征融合、注意力融合等。未找到写'未找到明确证据'。",
      "experimentEvidence": "中文，不超过 60 字。实验设置、对比实验、消融实验等。未找到写'未找到明确证据'。",
      "datasetEvidence": "中文，不超过 60 字。使用的数据集，如 FaceForensics++、Celeb-DF 等。未找到写'未找到明确证据'。",
      "generalizationEvidence": "中文，不超过 60 字。泛化能力、跨数据集测试等。未找到写'未找到明确证据'。",
      "limitation": "中文，不超过 60 字。该论文的局限性或不足。",
      "recommendation": "strong | extended | not_recommended"
    }
  ],
  "reviewOutline": [
    {
      "sectionTitle": "中文，综述小节标题，不超过 30 字。",
      "sectionGoal": "中文，不超过 60 字。说明这个小节解决什么问题。",
      "paperIds": ["适合放入该小节的论文 ID 数组"],
      "keyArgument": "中文，不超过 80 字。这个小节可以表达的核心观点。",
      "writingSuggestion": "中文，不超过 80 字。给出中文写作建议，如如何组织内容、如何对比等。"
    }
  ]
}

【研究方向划分要求】
1. 根据论文的 reviewCategory、relevanceReason、supportedClaim 等信息划分方向。
2. 方向数量建议 2-5 个，不要太多。
3. 每个方向必须包含至少 1 篇论文。
4. 方向名称要简洁明了，例如"频域分析方法"、"数据集与基准"、"时序建模方法"等。

【优先阅读排序要求】
1. 优先选择 label 为"strong"的论文。
2. 考虑证据级别（experiment、dataset、method 等）的完整性。
3. 优先阅读列表建议 3-5 篇。
4. priority 数字越小优先级越高。
5. reason 要具体说明为什么这篇值得优先阅读。

【局限性分析要求】
1. 诚实说明当前检索结果的不足。
2. 可以从以下角度分析：
   - 论文数量是否足够
   - 是否缺少某类方法（如频域方法、时序方法等）
   - 是否缺少最新论文
   - 是否缺少特定数据集或基准的论文
3. 不要编造不存在的不足。

【下一步建议要求】
1. 给出具体可执行的阅读顺序建议。
2. 如果需要补充检索，说明建议检索什么关键词。
3. 建议要针对用户的研究需求。

【论文对比矩阵要求】
1. 对每篇论文生成对比信息。
2. methodType 总结方法类型，如"频域分析方法"、"空间域方法"、"空频融合"、"时序建模"等。
3. 各类证据优先从 sectionRelevanceAnalysis 和 abstractRelevanceAnalysis 中提取。
4. 如果某类证据未找到，写"未找到明确证据"，不要编造。
5. limitation 要诚实说明该论文的不足之处。
6. recommendation 要与原论文的 label 保持一致或基于证据重新判断。

【综述写作大纲要求】
1. 生成 3-5 个综述小节。
2. 每个小节必须分配至少 1 篇论文。
3. sectionTitle 要能概括该小节主题。
4. keyArgument 要能表达该小节的核心观点。
5. writingSuggestion 要给出具体写作建议，如如何组织、如何对比不同方法。
6. 不要生成完整综述正文，只生成结构化大纲。

请对上述 ${papers.length} 篇论文生成综合分析，输出 JSON 对象：`;
}

function parseSynthesisResponse(content: string): PaperSynthesis {
  const cleanedContent = content.trim();

  // 提取 JSON
  const jsonBlockMatch = cleanedContent.match(/```json\s*([\s\S]*?)\s*```/);
  let jsonStr: string;
  if (jsonBlockMatch) {
    jsonStr = jsonBlockMatch[1].trim();
  } else {
    const arrayStart = cleanedContent.indexOf("{");
    const arrayEnd = cleanedContent.lastIndexOf("}");
    if (arrayStart >= 0 && arrayEnd > arrayStart) {
      jsonStr = cleanedContent.slice(arrayStart, arrayEnd + 1);
    } else {
      jsonStr = cleanedContent;
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (parseError) {
    console.error("[qwen/synthesis] JSON 解析失败:", parseError);
    throw new Error("合成分析返回内容无法解析为 JSON");
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("合成分析返回内容格式异常");
  }

  const result = parsed as Record<string, unknown>;

  // 构建合成结果，提供默认值
  const synthesis: PaperSynthesis = {
    overallSummary:
      typeof result.overallSummary === "string"
        ? result.overallSummary
        : "综合分析暂未生成",
    researchDirections: Array.isArray(result.researchDirections)
      ? result.researchDirections.map((d: unknown) => {
          const dir = d as Record<string, unknown>;
          return {
            name: typeof dir.name === "string" ? dir.name : "未分类",
            summary: typeof dir.summary === "string" ? dir.summary : "",
            paperIds: Array.isArray(dir.paperIds)
              ? dir.paperIds.filter((id) => typeof id === "string")
              : [],
          };
        })
      : [],
    priorityReadingList: Array.isArray(result.priorityReadingList)
      ? result.priorityReadingList.map((p: unknown) => {
          const item = p as Record<string, unknown>;
          return {
            id: typeof item.id === "string" ? item.id : "",
            title: typeof item.title === "string" ? item.title : "",
            priority: typeof item.priority === "number" ? item.priority : 5,
            reason: typeof item.reason === "string" ? item.reason : "",
          };
        })
      : [],
    limitations:
      typeof result.limitations === "string"
        ? result.limitations
        : "暂未发现明显不足",
    nextSteps:
      typeof result.nextSteps === "string"
        ? result.nextSteps
        : "建议优先阅读标记为强相关的论文",
    comparisonMatrix: Array.isArray(result.comparisonMatrix)
      ? result.comparisonMatrix.map((m: unknown) => {
          const item = m as Record<string, unknown>;
          return {
            id: typeof item.id === "string" ? item.id : "",
            title: typeof item.title === "string" ? item.title : "",
            methodType: typeof item.methodType === "string" ? item.methodType : "",
            spatialEvidence: typeof item.spatialEvidence === "string" ? item.spatialEvidence : "未找到明确证据",
            frequencyEvidence: typeof item.frequencyEvidence === "string" ? item.frequencyEvidence : "未找到明确证据",
            fusionEvidence: typeof item.fusionEvidence === "string" ? item.fusionEvidence : "未找到明确证据",
            experimentEvidence: typeof item.experimentEvidence === "string" ? item.experimentEvidence : "未找到明确证据",
            datasetEvidence: typeof item.datasetEvidence === "string" ? item.datasetEvidence : "未找到明确证据",
            generalizationEvidence: typeof item.generalizationEvidence === "string" ? item.generalizationEvidence : "未找到明确证据",
            limitation: typeof item.limitation === "string" ? item.limitation : "",
            recommendation: (item.recommendation as "strong" | "extended" | "not_recommended") || "extended",
          };
        })
      : [],
    reviewOutline: Array.isArray(result.reviewOutline)
      ? result.reviewOutline.map((o: unknown) => {
          const item = o as Record<string, unknown>;
          return {
            sectionTitle: typeof item.sectionTitle === "string" ? item.sectionTitle : "",
            sectionGoal: typeof item.sectionGoal === "string" ? item.sectionGoal : "",
            paperIds: Array.isArray(item.paperIds)
              ? item.paperIds.filter((id) => typeof id === "string")
              : [],
            keyArgument: typeof item.keyArgument === "string" ? item.keyArgument : "",
            writingSuggestion: typeof item.writingSuggestion === "string" ? item.writingSuggestion : "",
          };
        })
      : [],
  };

  return synthesis;
}

/**
 * 使用 Qwen 生成多论文综合分析
 */
export async function generatePaperSynthesisWithQwen(params: {
  keywords: string;
  detailDescription?: string;
  abstractText?: string;
  papers: PaperSynthesisInput[];
}): Promise<PaperSynthesis> {
  const { keywords, detailDescription, abstractText, papers } = params;

  if (!API_KEY) {
    throw new Error("DASHSCOPE_API_KEY 未配置");
  }

  // 限制分析论文数量
  const limitedPapers = papers.slice(0, AI_ANALYSIS_LIMIT);

  if (limitedPapers.length === 0) {
    throw new Error("没有论文可用于综合分析");
  }

  const messages = [
    {
      role: "system",
      content:
        "你是一位专业的论文综合分析助手。你需要根据用户检索条件和论文列表生成综合分析，包括整体总结、方向划分、优先阅读建议、局限性分析和下一步建议。输出必须是严格 JSON 格式。",
    },
    {
      role: "user",
      content: buildSynthesisPrompt(
        keywords,
        detailDescription,
        abstractText,
        limitedPapers
      ),
    },
  ];

  console.log("[qwen/synthesis] 开始调用 Qwen 合成分析...");
  console.log("[qwen/synthesis] 论文数量:", limitedPapers.length);
  console.log("[qwen/synthesis] 模型:", QWEN_MODEL);
  console.log("[qwen/synthesis] 关键词:", keywords);
  console.log("[qwen/synthesis] 超时设置:", QWEN_TIMEOUT_MS, "ms");

  const content = await callQwenWithTimeout(messages, QWEN_TIMEOUT_MS);

  console.log("[qwen/synthesis] Qwen 返回内容长度:", content.length);

  const synthesis = parseSynthesisResponse(content);

  console.log("[qwen/synthesis] 合成分析生成成功");
  console.log("[qwen/synthesis] 方向数量:", synthesis.researchDirections.length);
  console.log("[qwen/synthesis] 优先阅读数量:", synthesis.priorityReadingList.length);

  return synthesis;
}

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
export const AI_ANALYSIS_LIMIT = 10;

// 超时控制（毫秒），默认 120 秒，可通过环境变量覆盖
const QWEN_TIMEOUT_MS = parseInt(
  process.env.QWEN_TIMEOUT_MS ?? "120000",
  10
) || 120000;

// 局部片段截断长度（字符）
const SNIPPET_MAX_LENGTH = 1200;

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
  evidenceLevel: "method" | "experiment" | "dataset" | "ablation" | "generalization" | "spatialFrequency" | "mixed" | "not_found";
  matchedSections: string[];
  evidenceSummary: string;
  matchPoints: string;
  limitations: string;
  finalDecision: string;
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
  source: "qwen" | "local-title-fallback";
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

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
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
    userInputParts.push(`用户研究摘要/问题：${abstractText.trim()}`);
  }

  const userInput =
    userInputParts.join("\n") || "用户未提供具体关键词和描述";

  const paperList = papers
    .map((p, index) => {
      const parts: string[] = [`${index + 1}. [${p.id}] ${p.title}`];

      if (p.abstractSnippet && p.abstractSnippet.trim()) {
        parts.push(`摘要片段：${p.abstractSnippet.trim()}`);
      } else {
        parts.push("摘要片段：（未提供）");
      }

      if (p.introSnippet && p.introSnippet.trim()) {
        parts.push(`引言片段：${p.introSnippet.trim()}`);
      }

      // 添加局部章节片段（截断到最大长度）
      if (p.sectionSnippets) {
        const sectionParts: string[] = [];
        if (p.sectionSnippets.methodSnippet) {
          const snippet = p.sectionSnippets.methodSnippet.slice(0, SNIPPET_MAX_LENGTH);
          sectionParts.push(`方法：${snippet}${p.sectionSnippets.methodSnippet.length > SNIPPET_MAX_LENGTH ? "..." : ""}`);
        }
        if (p.sectionSnippets.experimentSnippet) {
          const snippet = p.sectionSnippets.experimentSnippet.slice(0, SNIPPET_MAX_LENGTH);
          sectionParts.push(`实验：${snippet}${p.sectionSnippets.experimentSnippet.length > SNIPPET_MAX_LENGTH ? "..." : ""}`);
        }
        if (p.sectionSnippets.datasetSnippet) {
          const snippet = p.sectionSnippets.datasetSnippet.slice(0, SNIPPET_MAX_LENGTH);
          sectionParts.push(`数据集：${snippet}${p.sectionSnippets.datasetSnippet.length > SNIPPET_MAX_LENGTH ? "..." : ""}`);
        }
        if (p.sectionSnippets.ablationSnippet) {
          const snippet = p.sectionSnippets.ablationSnippet.slice(0, SNIPPET_MAX_LENGTH);
          sectionParts.push(`消融：${snippet}${p.sectionSnippets.ablationSnippet.length > SNIPPET_MAX_LENGTH ? "..." : ""}`);
        }
        if (p.sectionSnippets.generalizationSnippet) {
          const snippet = p.sectionSnippets.generalizationSnippet.slice(0, SNIPPET_MAX_LENGTH);
          sectionParts.push(`泛化：${snippet}${p.sectionSnippets.generalizationSnippet.length > SNIPPET_MAX_LENGTH ? "..." : ""}`);
        }
        if (p.sectionSnippets.spatialFrequencySnippet) {
          const snippet = p.sectionSnippets.spatialFrequencySnippet.slice(0, SNIPPET_MAX_LENGTH);
          sectionParts.push(`空间/频域：${snippet}${p.sectionSnippets.spatialFrequencySnippet.length > SNIPPET_MAX_LENGTH ? "..." : ""}`);
        }
        if (sectionParts.length > 0) {
          parts.push(`局部章节片段:\n${sectionParts.join("\n")}`);
        }
      }

      return parts.join("\n");
    })
    .join("\n\n");

  return `你是一位论文相关性判断助手。请根据用户诉求、论文标题、摘要片段、引言片段和局部章节片段，判断每篇论文与用户需求的相关性，并生成中文"摘要级相关性分析"和"局部章节证据分析"。

【用户输入】
${userInput}

【候选论文】
${paperList}

【重要边界】
1. 只能基于标题、摘要片段、引言片段、局部章节片段和用户输入判断。
2. 不要假装阅读全文。
3. 不要编造论文实验内容、数据集、结果或方法细节。
4. 如果没有摘要片段，必须明确说明"当前未获得摘要片段，仅能基于标题判断"。
5. 如果有局部章节片段，必须优先基于对应片段说明匹配点和不足点。
6. 输出必须是纯 JSON 数组，不要 markdown，不要解释性前后文。

【label 规则】
- strong：高度符合用户具体要求，局部片段中有明确证据支持。
- extended：主题相关，但局部片段不足以证明完全满足具体要求。
- not_recommended：明显偏离用户研究方向。

【每个数组元素必须包含以下字段】
{
  "id": "论文 id，必须与输入一致",
  "label": "strong | extended | not_recommended",
  "relevanceScore": 0-100,
  "relevanceReason": "中文，不超过 80 字",
  "reviewCategory": "中文，不超过 20 字",
  "supportedClaim": "中文，不超过 80 字",
  "abstractRelevanceAnalysis": {
    "userNeed": "用一句话总结用户诉求",
    "abstractSummary": "总结摘要/引言中与用户诉求有关的内容；不是翻译全文",
    "matchPoints": "说明摘要/标题中哪些内容匹配用户要求",
    "limitations": "说明摘要中没有体现或无法确认的部分",
    "finalLabelReason": "解释为什么给出该 label"
  },
  "sectionRelevanceAnalysis": {
    "userNeed": "用一句话总结用户诉求",
    "evidenceLevel": "method | experiment | dataset | ablation | generalization | spatialFrequency | mixed | not_found",
    "matchedSections": ["命中的章节类型数组，如 experiment, dataset 等"],
    "evidenceSummary": "中文总结局部章节中与用户诉求相关的证据",
    "matchPoints": "说明哪些局部片段支持用户需求",
    "limitations": "说明局部片段中没有证明或仍不确定的部分",
    "finalDecision": "解释为什么最终是 strong / extended / not_recommended"
  }
}

【摘要级相关性分析要求】
- userNeed：必须结合关键词、细节描述、用户摘要。
- abstractSummary：如果有摘要片段，必须用中文概括摘要中相关内容；如果无摘要，写"当前未获得摘要片段，仅能基于标题判断"。
- matchPoints：必须具体。
- limitations：必须诚实说明缺失信息。
- finalLabelReason：必须解释 strong / extended / not_recommended 的原因。

【局部章节证据分析要求】
- userNeed：用一句话总结用户的研究需求。
- evidenceLevel：根据用户需求匹配的章节类型：
  - 用户需求涉及实验/评估/结果 → "experiment"
  - 用户需求涉及数据集 → "dataset"
  - 用户需求涉及消融实验 → "ablation"
  - 用户需求涉及泛化/跨数据集/跨域 → "generalization"
  - 用户需求涉及空间域/频域/融合 → "spatialFrequency"
  - 用户需求涉及方法架构 → "method"
  - 涉及多个类型 → "mixed"
  - 局部片段中无相关证据 → "not_found"
- matchedSections：列出所有命中的章节类型，如 ["experiment", "dataset"]。
- evidenceSummary：用中文总结局部片段中与用户需求相关的证据内容。
- matchPoints：具体说明哪些片段内容支持用户需求，例如"实验片段提到在 FaceForensics++ 和 Celeb-DF 上的对比实验，匹配用户对数据集的要求"。
- limitations：诚实说明局部片段中没有体现或无法确认的部分，例如"局部片段中未找到消融实验相关证据"或"当前未获得局部章节片段，仅能基于标题和摘要判断"。
- finalDecision：解释为什么给出该 label，必须与证据级别一致。

【优先匹配规则】
如果用户需求明确涉及以下方面，应重点查看对应片段：
- 实验需求 → 优先查看 experimentSnippet
- 数据集需求 → 优先查看 datasetSnippet
- 消融实验 → 优先查看 ablationSnippet
- 泛化/跨数据集 → 优先查看 generalizationSnippet / experimentSnippet
- 空间域/频域/融合 → 优先查看 spatialFrequencySnippet
- 方法结构 → 优先查看 methodSnippet

如果局部片段中没有找到明确证据，必须在 limitations 中说明"局部片段中未找到明确证据"。

请对上述 ${papers.length} 篇论文逐一判断，输出 JSON 数组：`;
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
        max_tokens: 5000,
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
      throw new Error("QWEN_TIMEOUT");
    }
    throw error;
  }
}

/**
 * 健壮的 JSON 解析函数
 * 处理 Qwen 可能返回的各种格式：
 * 1. ```json ... ```
 * 2. 前后带解释文字
 * 3. JSON 对象外有多余字符
 * 4. 字段缺失
 *
 * @param content Qwen 返回的原始内容
 * @param rawContentRef 可选引用，用于保存原始内容以便错误日志
 * @returns 清理后的 JSON 字符串
 */
export function robustParseJson(content: string, rawContentRef?: { value: string }): string {
  const cleanedContent = content.trim();

  // 保存原始内容用于错误日志
  if (rawContentRef) {
    rawContentRef.value = content;
  }

  // 1. 去掉 markdown code fence
  const jsonBlockMatch = cleanedContent.match(/```json\s*([\s\S]*?)\s*```/);
  if (jsonBlockMatch) {
    return jsonBlockMatch[1].trim();
  }

  const genericBlockMatch = cleanedContent.match(/```\s*([\s\S]*?)\s*```/);
  if (genericBlockMatch) {
    return genericBlockMatch[1].trim();
  }

  // 2. 尝试截取第一个 { 到最后一个 }，并验证是否可解析
  const objectStart = cleanedContent.indexOf("{");
  const objectEnd = cleanedContent.lastIndexOf("}");
  if (objectStart >= 0 && objectEnd > objectStart) {
    const extracted = cleanedContent.slice(objectStart, objectEnd + 1);
    try {
      JSON.parse(extracted); // 验证是否可解析
      return extracted;
    } catch {
      // 继续尝试其他方式
    }
  }

  // 3. 尝试截取第一个 [ 到最后一个 ]，并验证是否可解析
  const arrayStart = cleanedContent.indexOf("[");
  const arrayEnd = cleanedContent.lastIndexOf("]");
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    const extracted = cleanedContent.slice(arrayStart, arrayEnd + 1);
    try {
      JSON.parse(extracted); // 验证是否可解析
      return extracted;
    } catch {
      // 继续尝试其他方式
    }
  }

  // 4. 如果上面都失败，返回原始内容，让调用者处理错误
  return cleanedContent;
}

function extractJsonContent(content: string): string {
  return robustParseJson(content);
}

function normalizeAbstractRelevanceAnalysis(
  value: unknown,
  fallbackLabel: "strong" | "extended" | "not_recommended"
): AbstractRelevanceAnalysis {
  const source =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};

  return {
    userNeed: hasText(source.userNeed)
      ? source.userNeed.trim()
      : "用户诉求暂未生成",
    abstractSummary: hasText(source.abstractSummary)
      ? source.abstractSummary.trim()
      : "摘要级分析暂未生成",
    matchPoints: hasText(source.matchPoints)
      ? source.matchPoints.trim()
      : "匹配点暂未生成",
    limitations: hasText(source.limitations)
      ? source.limitations.trim()
      : "不足点暂未生成",
    finalLabelReason: hasText(source.finalLabelReason)
      ? source.finalLabelReason.trim()
      : `最终标签为 ${fallbackLabel}，但标签说明暂未生成`,
  };
}

function normalizeSectionRelevanceAnalysis(
  value: unknown,
  fallbackLabel: "strong" | "extended" | "not_recommended"
): SectionRelevanceAnalysis {
  const source =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};

  return {
    userNeed: hasText(source.userNeed)
      ? source.userNeed.trim()
      : "用户诉求暂未生成",
    evidenceLevel: (source.evidenceLevel as SectionRelevanceAnalysis["evidenceLevel"]) || "not_found",
    matchedSections: Array.isArray(source.matchedSections)
      ? source.matchedSections.filter((s) => typeof s === "string")
      : [],
    evidenceSummary: hasText(source.evidenceSummary)
      ? source.evidenceSummary.trim()
      : "局部章节证据分析暂未生成",
    matchPoints: hasText(source.matchPoints)
      ? source.matchPoints.trim()
      : "匹配点暂未生成",
    limitations: hasText(source.limitations)
      ? source.limitations.trim()
      : "不足点暂未生成",
    finalDecision: hasText(source.finalDecision)
      ? source.finalDecision.trim()
      : `最终判断为 ${fallbackLabel}，但判断理由暂未生成`,
  };
}

function parseQwenResponse(
  content: string,
  paperIds: Set<string>
): PaperRelevanceResult[] {
  const cleanedContent = extractJsonContent(content);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanedContent);
  } catch (parseError) {
    console.error("[qwen] JSON 解析失败:", parseError);
    console.error("[qwen] 原始内容:", content);
    console.error("[qwen] 清理后内容:", cleanedContent);
    throw new Error("Qwen 返回内容无法解析为 JSON");
  }

  if (!Array.isArray(parsed)) {
    console.error("[qwen] 返回内容不是数组:", parsed);
    throw new Error("Qwen 返回内容格式异常：不是数组");
  }

  const results: PaperRelevanceResult[] = [];

  for (const item of parsed) {
    if (typeof item !== "object" || item === null) {
      console.warn("[qwen] 跳过非对象元素:", item);
      continue;
    }

    const raw = item as Record<string, unknown>;

    const id = raw.id;
    const label = raw.label;
    const relevanceScore = raw.relevanceScore;
    const relevanceReason = raw.relevanceReason;
    const reviewCategory = raw.reviewCategory;
    const supportedClaim = raw.supportedClaim;

    if (typeof id !== "string" || !paperIds.has(id)) {
      console.warn("[qwen] 跳过无效 id:", id);
      continue;
    }

    if (
      label !== "strong" &&
      label !== "extended" &&
      label !== "not_recommended"
    ) {
      console.warn("[qwen] 跳过无效 label:", label);
      continue;
    }

    if (typeof relevanceScore !== "number" || relevanceScore < 0 || relevanceScore > 100) {
      console.warn("[qwen] 跳过无效 relevanceScore:", relevanceScore);
      continue;
    }

    if (typeof relevanceReason !== "string") {
      console.warn("[qwen] 跳过无效 relevanceReason:", relevanceReason);
      continue;
    }

    if (typeof reviewCategory !== "string") {
      console.warn("[qwen] 跳过无效 reviewCategory:", reviewCategory);
      continue;
    }

    if (typeof supportedClaim !== "string") {
      console.warn("[qwen] 跳过无效 supportedClaim:", supportedClaim);
      continue;
    }

    results.push({
      id,
      label,
      relevanceScore,
      relevanceReason,
      reviewCategory,
      supportedClaim,
      abstractRelevanceAnalysis: normalizeAbstractRelevanceAnalysis(
        raw.abstractRelevanceAnalysis,
        label
      ),
      sectionRelevanceAnalysis: normalizeSectionRelevanceAnalysis(
        raw.sectionRelevanceAnalysis,
        label
      ),
    });
  }

  return results;
}

/**
 * 使用 Qwen 大模型分析论文相关性
 */
export async function analyzePaperRelevanceWithQwen(params: {
  keywords: string;
  detailDescription?: string;
  abstractText?: string;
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
}): Promise<PaperRelevanceResult[]> {
  const { keywords, detailDescription, abstractText, papers } = params;

  if (!API_KEY) {
    throw new Error("DASHSCOPE_API_KEY 未配置");
  }

  // 限制分析论文数量
  const limitedPapers = papers.slice(0, AI_ANALYSIS_LIMIT);

  if (limitedPapers.length === 0) {
    return [];
  }

  const paperIds = new Set(limitedPapers.map((p) => p.id));

  const messages = [
    {
      role: "system",
      content:
        "你是一位专业的论文相关性判断助手。你需要优先理解用户具体诉求，并基于论文标题、摘要片段、引言片段和局部章节片段生成结构化中文相关性分析。不要假装阅读全文，不要编造实验细节。",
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
  console.log("[qwen] 关键词:", keywords);
  console.log("[qwen] 超时设置:", QWEN_TIMEOUT_MS, "ms");

  const content = await callQwenWithTimeout(messages, QWEN_TIMEOUT_MS);

  console.log("[qwen] Qwen 返回内容长度:", content.length);

  const results = parseQwenResponse(content, paperIds);

  console.log("[qwen] 解析成功，结果数量:", results.length);
  console.log("[qwen] 第一条摘要级分析:", results[0]?.abstractRelevanceAnalysis);
  console.log("[qwen] 第一条局部章节证据分析:", results[0]?.sectionRelevanceAnalysis);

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

1. correctedTitle: 论文的真实标题
   - 从文本中找到最可能的论文标题
   - 通常出现在第一页顶部或摘要上方
   - 如果不确定，保持原有标题
   - 如果现有标题看起来完整正确，可以保持不变

2. abstractSnippet: 摘要片段
   - 优先提取明确的 Abstract 摘要部分核心内容
   - 如果没有明确 Abstract，则从前几页中提取能概括论文研究目的、方法、贡献的段落作为 abstractSnippet
   - 如果使用的不是正式 Abstract，需要在 notes 中说明
   - 不要编造摘要内容，必须来自提供文本

3. introSnippet: 引言片段
   - 提取 Introduction 或引言部分的开头一小段
   - 如果找不到引言，返回空字符串

4. confidence: 置信度（0-1）
   - 如果找到正式标题和摘要，confidence >= 0.8
   - 如果只有标题或摘要之一，confidence 约 0.6-0.7
   - 如果都无法确定，confidence < 0.5

5. notes: 备注说明
   - 说明标题、摘要、引言的来源
   - 如果未找到明确 Abstract 或 Introduction，必须说明原因

## 输出要求（非常重要）

1. 输出必须是纯 JSON 对象，不要 markdown，不要用 \`\`\`json 包裹。
2. 不要输出任何解释性文字，只要 JSON。
3. 所有字段必须存在，不能缺失。
4. correctedTitle 不能为空，找不到就保持原标题。
5. confidence 为 0-1 之间的数字。
6. 标题保持原文；notes 使用中文。
7. abstractSnippet 和 introSnippet 找不到就返回空字符串 ""。

请输出严格的 JSON 对象，例如：
{"correctedTitle":"...","abstractSnippet":"...","introSnippet":"...","confidence":0.8,"notes":"..."}

现在请提取：`;
}

function parseMetadataExtractionResponse(
  content: string,
  existingTitle: string
): PaperMetadataExtractionResult {
  const rawContentRef = { value: "" };
  const cleanedContent = robustParseJson(content, rawContentRef);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanedContent);
  } catch (parseError) {
    console.error("[qwen/metadata] JSON 解析失败:", parseError);
    console.error("[qwen/metadata] 原始内容:", content);
    console.error("[qwen/metadata] 清理后内容:", cleanedContent);
    // 不要抛出错误，返回默认结果，让调用者记录 issue
    return {
      correctedTitle: existingTitle,
      abstractSnippet: "",
      introSnippet: "",
      confidence: 0,
      notes: "Qwen 返回内容无法解析为 JSON",
    };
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
  console.log("[qwen/metadata] firstPagesText length:", firstPagesText.length);
  console.log("[qwen/metadata] limitedText length:", limitedText.length);

  const content = await callQwenWithTimeout(messages, QWEN_TIMEOUT_MS);

  console.log("[qwen/metadata] Qwen 返回内容长度:", content.length);

  const result = parseMetadataExtractionResponse(content, existingTitle);

  console.log("[qwen/metadata] 提取完成:", {
    correctedTitle: result.correctedTitle,
    confidence: result.confidence,
    abstractSnippetLength: result.abstractSnippet.length,
    introSnippetLength: result.introSnippet.length,
    notes: result.notes,
  });

  return result;
}

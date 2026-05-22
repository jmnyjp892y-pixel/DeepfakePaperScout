/**
 * Qwen / DashScope OpenAI-compatible API 调用模块
 * 用于论文相关性判断和元数据提取
 */

const QWEN_BASE_URL =
  process.env.QWEN_BASE_URL ??
  "https://dashscope.aliyuncs.com/compatible-mode/v1";

const QWEN_MODEL = process.env.QWEN_MODEL ?? "qwen-plus";

const API_KEY = process.env.DASHSCOPE_API_KEY;

const REQUEST_TIMEOUT_MS = 60000; // 60 秒超时

export interface PaperRelevanceInput {
  id: string;
  title: string;
}

export interface PaperWithSnippets {
  id: string;
  title: string;
  abstractSnippet?: string;
  introSnippet?: string;
}

export interface PaperRelevanceResult {
  id: string;
  label: "strong" | "extended" | "not_recommended";
  relevanceScore: number;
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

function buildPrompt(
  keywords: string,
  detailDescription: string | undefined,
  abstractText: string | undefined,
  papers: PaperWithSnippets[]
): string {
  const userInputParts: string[] = [];

  if (keywords.trim()) {
    userInputParts.push(`**关键词**: ${keywords.trim()}`);
  }

  if (detailDescription && detailDescription.trim()) {
    userInputParts.push(`**细节描述**: ${detailDescription.trim()}`);
  }

  if (abstractText && abstractText.trim()) {
    userInputParts.push(`**研究摘要/问题**: ${abstractText.trim()}`);
  }

  const userInput =
    userInputParts.join("\n\n") || "用户未提供具体关键词和描述";

  // 构建论文列表，包含摘要片段（如果有）
  const paperList = papers
    .map((p, index) => {
      let entry = `${index + 1}. [${p.id}] ${p.title}`;
      if (p.abstractSnippet && p.abstractSnippet.trim()) {
        entry += `\n   摘要：${p.abstractSnippet}`;
      }
      return entry;
    })
    .join("\n");

  return `你是一位论文相关性判断助手。你的任务是根据用户输入的研究信息，判断每篇论文与用户研究需求的相关性，并生成摘要级相关性分析。

## 用户输入

${userInput}

## 候选论文列表

${paperList}

## 信息来源说明

- **不要假装阅读全文**，只能基于标题和摘要片段（如有）进行判断
- 不要编造论文的实验内容、方法细节或结论
- 如果论文提供了摘要片段，优先根据摘要内容判断相关性

## 判断规则（按优先级）

### 1. 细节描述权重最高
- 如果用户提供了细节描述，这是判断强相关性的核心依据
- 例如用户说"找空间域和频域融合"，则标题或摘要应包含 spatial/frequency/fusion 等关键词才能判断为 strong

### 2. 研究摘要/问题辅助判断
- 如果用户提供了研究摘要或具体研究问题，用它来理解用户的研究目标
- 例如用户提到"跨数据集泛化能力"，则优先关注标题或摘要涉及 generalization/cross-dataset 的论文

### 3. 关键词是基础检索主题
- 关键词定义了研究的大方向，但不足以保证 strong 相关性
- 例如"deepfake detection"是主题，但无法区分具体技术路线

### 4. 摘要片段优先参考
- 如果论文提供了摘要片段，优先根据摘要内容判断相关性
- 摘要能够提供更多关于方法、任务、贡献的信息

### 5. 保守判断原则
- 如果标题和摘要（如有）无法支持用户的具体要求，判断为 extended 或 not_recommended
- 如果与用户关键词泛泛相关但无具体技术匹配，判断为 extended
- 如果明显偏离用户研究方向，判断为 not_recommended

### 6. 强相关性标准
判断为 strong 需同时满足：
- 标题或摘要包含用户关键词或同义表述
- 与细节描述中的具体技术要求匹配
- 或与研究摘要中的核心问题直接相关

### 7. 扩展阅读标准
判断为 extended 的情况：
- 与用户关键词主题相关，但无细节描述的特定技术
- 涉及用户研究方向的周边领域
- 信息不足以确认是否满足具体要求，但主题相关

### 8. 不推荐标准
判断为 not_recommended 的情况：
- 与用户关键词无明显关联
- 涉及完全不同的研究领域
- 明确显示论文不解决用户关心的问题

## 输出要求

1. **输出必须是纯 JSON 数组格式，不要输出 markdown**
2. 数组中每个元素必须包含：
   - id: 论文 id，必须与输入一致
   - label: "strong" | "extended" | "not_recommended"
   - relevanceScore: 0-100 的整数
   - relevanceReason: 中文，说明为什么与用户需求相关（**不超过 80 字**）
   - reviewCategory: 中文综述分类（**不超过 20 字**）
   - supportedClaim: 中文可支撑观点（**不超过 80 字**）
   - abstractRelevanceAnalysis: 摘要级相关性分析（必须包含，结构见下方）
3. 所有文字字段使用中文
4. **严格控制输出长度，避免冗长**

## abstractRelevanceAnalysis 结构

每个论文必须包含 abstractRelevanceAnalysis 对象，结构如下：

{
  "userNeed": "用户诉求，总结用户的研究需求和关注点",
  "abstractSummary": "摘要内容，总结论文摘要中与用户诉求有关的内容（不是翻译全文）",
  "matchPoints": "匹配点，说明摘要中哪些内容匹配用户要求",
  "limitations": "不足点，说明摘要中没有体现或无法确认的部分",
  "finalLabelReason": "最终标签说明，解释为什么给出 strong/extended/not_recommended"
}

### 撰写要求

1. **userNeed**: 基于用户关键词、细节描述、研究摘要，用 1 句话总结用户的核心诉求

2. **abstractSummary**:
   - 如果有 abstractSnippet，基于摘要内容总结与用户诉求相关的部分
   - 如果没有 abstractSnippet，写"当前未获得摘要片段，仅能基于标题判断"

3. **matchPoints**:
   - 必须具体说明摘要中哪些词、方法或结论匹配用户需求
   - 例如："摘要明确提到 frequency features 和 three-branch network，与用户关注的频域方向高度相关"

4. **limitations**:
   - 说明摘要中没有体现或无法确认的部分
   - 如果仅基于标题判断，必须写"当前未获得摘要片段，仅能基于标题判断，无法确认具体方法细节"
   - 例如："摘要中未明确说明空间域与频域融合机制，空间域相关性仍需后续阅读全文确认"

5. **finalLabelReason**:
   - 必须解释为什么给出这个 label
   - 例如："摘要明确提及频率感知方法，与用户关键词高度匹配，但缺乏空间域融合细节，故标记为强相关"
   - 例如："当前仅基于标题判断，标题包含 Deepfake Detection，与用户主题相关但无法确认具体技术路线，故标记为扩展阅读"

## 输出示例

[
  {
    "id": "P001",
    "label": "strong",
    "relevanceScore": 92,
    "relevanceReason": "根据摘要内容，该论文提出空间 - 频域协同学习方法，直接匹配用户关于多域融合的具体需求",
    "reviewCategory": "深度伪造检测方法",
    "supportedClaim": "空间域与频域协同学习可提升深度伪造检测的泛化能力和鲁棒性",
    "abstractRelevanceAnalysis": {
      "userNeed": "寻找与空间域、频域特征相关的深度伪造检测论文",
      "abstractSummary": "该论文关注频率特征分析，并提出频率感知的三分支网络用于深度伪造检测",
      "matchPoints": "摘要明确提到 frequency features，与用户关注的频域方向高度相关",
      "limitations": "摘要中未明确说明空间域与频域融合机制，空间域相关性仍需后续阅读全文确认",
      "finalLabelReason": "摘要明确提及频率感知方法，与用户关键词高度匹配，但缺乏空间域融合细节，故标记为强相关"
    }
  },
  {
    "id": "P002",
    "label": "extended",
    "relevanceScore": 65,
    "relevanceReason": "当前仅基于标题判断，标题涉及 Deepfake Detection 但未明确提及频域方法，可作为扩展阅读对比",
    "reviewCategory": "深度伪造检测方法",
    "supportedClaim": "深度伪造检测任务的基础方法和 baseline",
    "abstractRelevanceAnalysis": {
      "userNeed": "寻找与空间域、频域特征相关的深度伪造检测论文",
      "abstractSummary": "当前未获得摘要片段，仅能基于标题判断",
      "matchPoints": "标题包含 DeepFake Detection，与用户研究主题相关",
      "limitations": "当前未获得摘要片段，仅能基于标题判断，无法确认是否涉及频域方法",
      "finalLabelReason": "仅基于标题判断，虽与主题相关但无法确认具体技术路线，故标记为扩展阅读"
    }
  }
]

请对上述 ${papers.length} 篇论文逐一判断，输出 JSON 数组（不要输出任何其他内容）：`;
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
        max_tokens: 2000,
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

function parseQwenResponse(
  content: string,
  paperIds: Set<string>
): PaperRelevanceResult[] {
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

    const {
      id,
      label,
      relevanceScore,
      relevanceReason,
      reviewCategory,
      supportedClaim,
    } = item as Record<string, unknown>;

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

    // 解析 abstractRelevanceAnalysis 字段
    let abstractRelevanceAnalysis: PaperRelevanceResult["abstractRelevanceAnalysis"] = undefined;
    const analysisObj = (item as Record<string, unknown>).abstractRelevanceAnalysis;
    if (typeof analysisObj === "object" && analysisObj !== null) {
      const analysis = analysisObj as Record<string, unknown>;
      const userNeed = typeof analysis.userNeed === "string" ? analysis.userNeed : "";
      const abstractSummary = typeof analysis.abstractSummary === "string" ? analysis.abstractSummary : "";
      const matchPoints = typeof analysis.matchPoints === "string" ? analysis.matchPoints : "";
      const limitations = typeof analysis.limitations === "string" ? analysis.limitations : "";
      const finalLabelReason = typeof analysis.finalLabelReason === "string" ? analysis.finalLabelReason : "";

      if (userNeed || abstractSummary || matchPoints || limitations || finalLabelReason) {
        abstractRelevanceAnalysis = { userNeed, abstractSummary, matchPoints, limitations, finalLabelReason };
      }
    }

    results.push({
      id,
      label: label as "strong" | "extended" | "not_recommended",
      relevanceScore,
      relevanceReason,
      reviewCategory,
      supportedClaim,
      abstractRelevanceAnalysis,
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
  }>;
}): Promise<PaperRelevanceResult[]> {
  const { keywords, detailDescription, abstractText, papers } = params;

  if (!API_KEY) {
    throw new Error("DASHSCOPE_API_KEY 未配置");
  }

  const limitedPapers = papers.slice(0, 10);

  if (limitedPapers.length === 0) {
    return [];
  }

  const paperIds = new Set(limitedPapers.map((p) => p.id));

  const messages = [
    {
      role: "system",
      content:
        "你是一位专业的论文相关性判断助手。你需要优先理解用户的具体研究需求（细节描述和研究摘要），而不是简单匹配关键词。根据用户输入的完整信息，客观、准确地判断每篇论文的相关性。判断时要说明为什么与用户需求相关，不要编造论文内容。",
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

  const content = await callQwenWithTimeout(messages, REQUEST_TIMEOUT_MS);

  console.log("[qwen] Qwen 返回内容长度:", content.length);

  const results = parseQwenResponse(content, paperIds);

  console.log("[qwen] 解析成功，结果数量:", results.length);

  const resultIds = new Set(results.map((r) => r.id));
  const missingIds = limitedPapers
    .map((p) => p.id)
    .filter((id) => !resultIds.has(id));

  if (missingIds.length > 0) {
    console.warn(
      "[qwen] 以下论文未被覆盖:",
      missingIds
    );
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
   - 优先提取文本中明确的 Abstract / 摘要部分核心内容（前 2-3 句）
   - 如果没有明确 Abstract，不要直接返回空字符串；请从前几页中选择能够概括论文研究目的、方法或主要贡献的连续段落作为 abstractSnippet
   - 如果使用的是概括性片段而非正式 Abstract，必须在 notes 中说明
   - abstractSnippet 必须来自提供的 PDF 前几页文本，不要编造摘要内容
   - 只有在前几页文本确实没有任何可概括研究目的、方法或贡献的内容时，才返回空字符串 ""

3. **introSnippet**: 引言片段
   - 优先提取 Introduction 或引言部分的开头一小段（1-2 句）
   - 如果没有明确 Introduction，可以提取前几页中介绍研究背景或问题动机的连续片段
   - 如果使用的是背景/动机片段而非正式 Introduction，必须在 notes 中说明
   - introSnippet 必须来自提供的 PDF 前几页文本，不要编造
   - 只有确实找不到可用背景/引言内容时，才返回空字符串 ""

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
  console.log("[qwen/metadata] firstPagesText length:", firstPagesText.length);
  console.log("[qwen/metadata] limitedText length:", limitedText.length);

  const content = await callQwenWithTimeout(messages, REQUEST_TIMEOUT_MS);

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

/**
 * Qwen / DashScope OpenAI-compatible API 调用模块
 * 用于论文相关性判断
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

export interface PaperRelevanceResult {
  id: string;
  label: "strong" | "extended" | "not_recommended";
  relevanceScore: number;
  relevanceReason: string;
  reviewCategory: string;
  supportedClaim: string;
}

export interface QwenRelevanceResponse {
  results: PaperRelevanceResult[];
  source: "qwen" | "local-title-fallback";
  shouldFallbackToLocal?: boolean;
  message?: string;
}

function buildPrompt(
  keywords: string,
  detailDescription: string | undefined,
  abstractText: string | undefined,
  papers: PaperRelevanceInput[]
): string {
  const userInputParts: string[] = [];

  if (keywords.trim()) {
    userInputParts.push(`**关键词**：${keywords.trim()}`);
  }

  if (detailDescription && detailDescription.trim()) {
    userInputParts.push(`**细节描述**：${detailDescription.trim()}`);
  }

  if (abstractText && abstractText.trim()) {
    userInputParts.push(`**研究摘要/问题**：${abstractText.trim()}`);
  }

  const userInput =
    userInputParts.join("\n\n") || "用户未提供具体关键词和描述";

  const paperList = papers
    .map((p, index) => `${index + 1}. [${p.id}] ${p.title}`)
    .join("\n");

  return `你是一位论文相关性判断助手。你的任务是根据用户输入的研究信息，判断每篇论文的标题与用户研究需求的相关性。

## 用户输入

${userInput}

## 候选论文列表（仅基于标题判断）

${paperList}

## 判断规则（按优先级）

### 1. 细节描述权重最高
- 如果用户提供了细节描述，这是判断强相关性的核心依据
- 例如用户说"找空间域和频域融合"，则标题应包含 spatial/frequency/fusion 等关键词才能判断为 strong

### 2. 研究摘要/问题辅助判断
- 如果用户提供了研究摘要或具体研究问题，用它来理解用户的研究目标
- 例如用户提到"跨数据集泛化能力"，则优先关注标题涉及 generalization/cross-dataset 的论文

### 3. 关键词是基础检索主题
- 关键词定义了研究的大方向，但不足以保证 strong 相关性
- 例如"deepfake detection"是主题，但无法区分具体技术路线

### 4. 标题是唯一论文信息来源
- 你只能看到论文标题，不能假装已经阅读 PDF 正文
- 不要编造论文的实验内容、方法细节或结论

### 5. 保守判断原则
- 如果标题无法支持用户的具体要求，判断为 extended 或 not_recommended
- 如果标题与用户关键词泛泛相关但无具体技术匹配，判断为 extended
- 如果标题明显偏离用户研究方向，判断为 not_recommended

### 6. 强相关性标准
判断为 strong 需同时满足：
- 标题包含用户关键词或同义表述
- 标题与细节描述中的具体技术要求匹配
- 或标题与研究摘要中的核心问题直接相关

### 7. 扩展阅读标准
判断为 extended 的情况：
- 标题与用户关键词主题相关，但无细节描述的特定技术
- 标题涉及用户研究方向的周边领域
- 标题信息不足以确认是否满足具体要求，但主题相关

### 8. 不推荐标准
判断为 not_recommended 的情况：
- 标题与用户关键词无明显关联
- 标题涉及完全不同的研究领域
- 标题明确显示论文不解决用户关心的问题

## 输出要求

1. **输出必须是纯 JSON 数组格式，不要输出 markdown**
2. 数组中每个元素必须包含：
   - id: 论文 id，必须与输入一致
   - label: "strong" | "extended" | "not_recommended"
   - relevanceScore: 0-100 的整数
   - relevanceReason: 中文，说明为什么与用户需求相关（**不超过 80 字**）
   - reviewCategory: 中文综述分类（**不超过 20 字**）
   - supportedClaim: 中文可支撑观点（**不超过 80 字**）
3. 所有文字字段使用中文
4. **严格控制输出长度，避免冗长**

## relevanceReason 撰写要求

推荐理由必须说明"为什么与用户需求相关"，应体现：

1. 如果用户提供了细节描述，说明标题是否匹配细节中的技术要求
2. 如果用户提供了研究摘要，说明标题如何关联用户的研究问题
3. 避免只写"标题包含 X 关键词"这种泛泛描述
4. 尽量具体，例如：
   - 好："标题包含 Frequency-Aware 和 Deepfake Detection，能够支撑用户关于频域特征在深度伪造检测中的研究需求"
   - 差："标题包含 deepfake"

## 输出示例

[
  {
    "id": "P001",
    "label": "strong",
    "relevanceScore": 92,
    "relevanceReason": "标题明确提及 Spatial-Frequency Collaborative Learning，直接匹配用户关于空间域和频域融合的具体需求，且论文明确面向 Deepfake Detection 任务",
    "reviewCategory": "深度伪造检测方法",
    "supportedClaim": "空间域与频域协同学习可提升深度伪造检测的泛化能力和鲁棒性"
  },
  {
    "id": "P002",
    "label": "extended",
    "relevanceScore": 65,
    "relevanceReason": "标题涉及 Deepfake Detection，与用户基础关键词匹配，但未明确提及频域或融合方法，可能是纯空间域方法，可作为扩展阅读对比",
    "reviewCategory": "深度伪造检测方法",
    "supportedClaim": "深度伪造检测任务的基础方法和baseline"
  },
  {
    "id": "P003",
    "label": "not_recommended",
    "relevanceScore": 15,
    "relevanceReason": "标题聚焦于人脸图像超分辨率重建，虽然涉及图像生成但核心任务不是深度伪造检测，与用户研究需求关联度低",
    "reviewCategory": "图像超分辨率",
    "supportedClaim": "不适用于支撑用户当前研究问题"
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
        temperature: 0.1, // 低温度保证输出稳定
        max_tokens: 2000, // 输出长度受限，降低 token 上限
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
  // 尝试去除 markdown 代码块标记
  let cleanedContent = content.trim();

  // 去除 ```json ... ``` 标记
  const jsonBlockMatch = cleanedContent.match(/```json\s*([\s\S]*?)\s*```/);
  if (jsonBlockMatch) {
    cleanedContent = jsonBlockMatch[1];
  } else {
    // 去除 ``` ... ``` 标记
    const genericBlockMatch = cleanedContent.match(/```\s*([\s\S]*?)\s*```/);
    if (genericBlockMatch) {
      cleanedContent = genericBlockMatch[1];
    }
  }

  // 尝试解析 JSON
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

    // 验证必填字段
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
      label: label as "strong" | "extended" | "not_recommended",
      relevanceScore,
      relevanceReason,
      reviewCategory,
      supportedClaim,
    });
  }

  return results;
}

/**
 * 使用 Qwen 大模型分析论文相关性
 *
 * @param params - 分析参数
 * @param params.keywords - 用户关键词
 * @param params.detailDescription - 用户细节描述（可选）
 * @param params.abstractText - 用户摘要（可选）
 * @param params.papers - 待分析的论文列表（最多 10 篇）
 * @returns 相关性分析结果
 * @throws 当 API 调用失败或返回格式异常时抛出错误
 */
export async function analyzePaperRelevanceWithQwen(params: {
  keywords: string;
  detailDescription?: string;
  abstractText?: string;
  papers: Array<{ id: string; title: string }>;
}): Promise<PaperRelevanceResult[]> {
  const { keywords, detailDescription, abstractText, papers } = params;

  if (!API_KEY) {
    throw new Error("DASHSCOPE_API_KEY 未配置");
  }

  // 限制最多分析 10 篇论文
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

  // 验证返回结果是否覆盖所有输入的论文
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

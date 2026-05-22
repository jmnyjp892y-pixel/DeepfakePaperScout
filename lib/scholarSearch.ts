/**
 * 学术论文年份检索模块
 * 通过学术元数据 API 查询论文发表年份
 *
 * 查询顺序：
 * 1. OpenAlex (https://openalex.org)
 * 2. Semantic Scholar (https://api.semanticscholar.org)
 * 3. Crossref (https://api.crossref.org)
 */

export interface PublicationYearResult {
  year: number;
  source: "openalex" | "semantic_scholar" | "crossref" | "none";
  matchedTitle: string;
  confidence: number;
  url?: string;
  reason: string;
  searchAttempts?: string[];
}

/**
 * 根据标题查找论文发表年份
 *
 * @param params.title - 论文标题
 * @returns 年份检索结果
 */
export async function findPublicationYearByTitle(params: {
  title: string;
}): Promise<PublicationYearResult> {
  const { title } = params;

  if (!title || title.trim().length === 0) {
    return {
      year: 0,
      source: "none",
      matchedTitle: "",
      confidence: 0,
      reason: "标题为空",
    };
  }

  // 尝试顺序：OpenAlex -> Semantic Scholar -> Crossref
  const sources = [
    { name: "openalex" as const, fn: searchOpenAlex },
    { name: "semantic_scholar" as const, fn: searchSemanticScholar },
    { name: "crossref" as const, fn: searchCrossref },
  ];

  for (const { name, fn } of sources) {
    console.log(`[scholar] 尝试 ${name} 搜索：${title.substring(0, 50)}...`);

    try {
      const result = await fn(title);

      if (result.year > 0 && result.confidence >= 0.85) {
        console.log(`[scholar] ${name} 找到高置信度结果:`, result);
        return result;
      } else if (result.year > 0) {
        console.log(`[scholar] ${name} 找到结果但置信度不足:`, result);
        // 保存第一个找到的结果作为备选
      }
    } catch (error) {
      console.warn(`[scholar] ${name} 搜索失败:`, error);
    }
  }

  // 如果所有源都没有找到高置信度结果，返回 none
  return {
    year: 0,
    source: "none",
    matchedTitle: "",
    confidence: 0,
    reason: "未能在任何学术数据库中找到高置信度匹配",
  };
}

/**
 * 使用 OpenAlex API 搜索论文年份
 * https://docs.openalex.org/api-entities/works/search-works
 */
async function searchOpenAlex(
  title: string
): Promise<PublicationYearResult> {
  // 生成多个搜索变体
  const titleVariants = generateTitleVariants(title);

  let bestResult: PublicationYearResult | null = null;
  const searchAttempts: string[] = [];

  for (const searchTitle of titleVariants) {
    // 修复：使用 search= 参数替代 filter=title.search:
    // https://docs.openalex.org/api-entities/works/search-works
    const url = `https://api.openalex.org/works?search=${encodeURIComponent(
      searchTitle
    )}&per_page=5`;

    searchAttempts.push("openalex");

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        // 400 错误通常是搜索词问题，记录警告但继续尝试其他变体
        if (response.status === 400) {
          console.warn(`[scholar] OpenAlex 400 错误，搜索词：${searchTitle}`);
          continue;
        }
        throw new Error(`OpenAlex API 返回 ${response.status}`);
      }

      const data = await response.json();
      const works = data.results || [];

      for (const work of works) {
        const workTitle = work.title || "";
        const workYear = work.publication_year || 0;
        const workUrl = work.doi || work.url || undefined;

        const confidence = calculateTitleSimilarity(title, workTitle);

        if (confidence >= 0.85 && workYear > 0) {
          return {
            year: workYear,
            source: "openalex",
            matchedTitle: workTitle,
            confidence,
            url: workUrl,
            reason: `OpenAlex 匹配：标题相似度 ${confidence.toFixed(2)}`,
            searchAttempts,
          };
        }

        // 保存最佳结果
        if (!bestResult || confidence > bestResult.confidence) {
          bestResult = {
            year: workYear,
            source: "openalex",
            matchedTitle: workTitle,
            confidence,
            url: workUrl,
            reason: `OpenAlex 最佳匹配：标题相似度 ${confidence.toFixed(2)}`,
            searchAttempts,
          };
        }
      }
    } catch (error) {
      console.warn(`[scholar] OpenAlex 搜索变体失败：${searchTitle}`, error);
      // 继续尝试其他变体
    }
  }

  return (
    bestResult || {
      year: 0,
      source: "openalex",
      matchedTitle: "",
      confidence: 0,
      reason: "OpenAlex 未找到匹配结果",
      searchAttempts,
    }
  );
}

/**
 * 使用 Semantic Scholar API 搜索论文年份
 * https://api.semanticscholar.org/api-docs/
 */
async function searchSemanticScholar(
  title: string
): Promise<PublicationYearResult> {
  const titleVariants = generateTitleVariants(title);

  let bestResult: PublicationYearResult | null = null;
  const searchAttempts: string[] = [];

  for (const searchTitle of titleVariants) {
    const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(
      searchTitle
    )}&fields=title,year,url&limit=5`;

    searchAttempts.push("semantic_scholar");

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        // 429 限流错误：记录日志并继续尝试 Crossref，不抛出异常
        if (response.status === 429) {
          console.warn(`[scholar] Semantic Scholar 429 限流，跳过此源`);
          return {
            year: 0,
            source: "semantic_scholar",
            matchedTitle: "",
            confidence: 0,
            reason: "Semantic Scholar 请求限流 (429)",
            searchAttempts,
          };
        }
        throw new Error(`Semantic Scholar API 返回 ${response.status}`);
      }

      const data = await response.json();
      const papers = data.data || [];

      for (const paper of papers) {
        const paperTitle = paper.title || "";
        const paperYear = paper.year || 0;
        const paperUrl = paper.url || undefined;

        const confidence = calculateTitleSimilarity(title, paperTitle);

        if (confidence >= 0.85 && paperYear > 0) {
          return {
            year: paperYear,
            source: "semantic_scholar",
            matchedTitle: paperTitle,
            confidence,
            url: paperUrl,
            reason: `Semantic Scholar 匹配：标题相似度 ${confidence.toFixed(2)}`,
            searchAttempts,
          };
        }

        if (!bestResult || confidence > bestResult.confidence) {
          bestResult = {
            year: paperYear,
            source: "semantic_scholar",
            matchedTitle: paperTitle,
            confidence,
            url: paperUrl,
            reason: `Semantic Scholar 最佳匹配：标题相似度 ${confidence.toFixed(2)}`,
            searchAttempts,
          };
        }
      }
    } catch (error) {
      console.warn(`[scholar] Semantic Scholar 搜索变体失败：${searchTitle}`, error);
      // 继续尝试其他变体
    }
  }

  return (
    bestResult || {
      year: 0,
      source: "semantic_scholar",
      matchedTitle: "",
      confidence: 0,
      reason: "Semantic Scholar 未找到匹配结果",
      searchAttempts,
    }
  );
}

/**
 * 使用 Crossref API 搜索论文年份
 * https://github.com/CrossRef/rest-api-doc
 */
async function searchCrossref(
  title: string
): Promise<PublicationYearResult> {
  const titleVariants = generateTitleVariants(title);

  let bestResult: PublicationYearResult | null = null;
  const searchAttempts: string[] = [];

  for (const searchTitle of titleVariants.slice(0, 2)) {
    const url = `https://api.crossref.org/works?query.title=${encodeURIComponent(
      searchTitle
    )}&rows=5&select=title,created,URL`;

    searchAttempts.push("crossref");

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        // 400 错误通常是搜索词问题，记录警告但继续尝试其他变体
        if (response.status === 400) {
          console.warn(`[scholar] Crossref 400 错误，搜索词：${searchTitle}`);
          continue;
        }
        throw new Error(`Crossref API 返回 ${response.status}`);
      }

      const data = await response.json();
      const items = data.message?.items || [];

      for (const item of items) {
        const itemTitle = Array.isArray(item.title)
          ? item.title[0]
          : item.title || "";
        const createdDate = item.created?.["date-parts"]?.[0];
        const itemYear = createdDate ? parseInt(createdDate[0], 10) : 0;
        const itemUrl = item.URL || undefined;

        const confidence = calculateTitleSimilarity(title, itemTitle);

        if (confidence >= 0.85 && itemYear > 0) {
          return {
            year: itemYear,
            source: "crossref",
            matchedTitle: itemTitle,
            confidence,
            url: itemUrl,
            reason: `Crossref 匹配：标题相似度 ${confidence.toFixed(2)}`,
            searchAttempts,
          };
        }

        if (!bestResult || confidence > bestResult.confidence) {
          bestResult = {
            year: itemYear,
            source: "crossref",
            matchedTitle: itemTitle,
            confidence,
            url: itemUrl,
            reason: `Crossref 最佳匹配：标题相似度 ${confidence.toFixed(2)}`,
            searchAttempts,
          };
        }
      }
    } catch (error) {
      console.warn(`[scholar] Crossref 搜索变体失败：${searchTitle}`, error);
      // 继续尝试其他变体
    }
  }

  return (
    bestResult || {
      year: 0,
      source: "crossref",
      matchedTitle: "",
      confidence: 0,
      reason: "Crossref 未找到匹配结果",
      searchAttempts,
    }
  );
}

/**
 * 计算两个标题的相似度
 * 使用归一化和 token overlap 方法
 */
function calculateTitleSimilarity(title1: string, title2: string): number {
  if (!title1 || !title2) return 0;

  const norm1 = normalizeTitle(title1);
  const norm2 = normalizeTitle(title2);

  // 完全匹配
  if (norm1 === norm2) return 1.0;

  // 子串匹配
  if (norm1.includes(norm2) || norm2.includes(norm1)) {
    const shorter = norm1.length < norm2.length ? norm1 : norm2;
    const longer = norm1.length < norm2.length ? norm2 : norm1;
    return 0.7 + (0.3 * shorter.length) / longer.length;
  }

  // Token overlap
  const tokens1 = new Set(norm1.split(/\s+/));
  const tokens2 = new Set(norm2.split(/\s+/));

  const intersection = new Set([...tokens1].filter((t) => tokens2.has(t)));
  const union = new Set([...tokens1, ...tokens2]);

  if (union.size === 0) return 0;

  const jaccard = intersection.size / union.size;

  // Jaccard 相似度映射到 0.5-1.0 范围
  return 0.5 + jaccard * 0.5;
}

/**
 * 归一化标题
 * - 转小写
 * - 去掉标点
 * - 去掉多余空格
 */
function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\w\s]/g, " ") // 标点转空格
    .replace(/\s+/g, " ") // 多余空格合并
    .trim();
}

/**
 * 生成标题变体用于搜索
 * 1. 原始标题
 * 2. 去掉副标题（冒号后内容）
 * 3. 标题前半段
 * 4. 核心关键词组合
 */
function generateTitleVariants(title: string): string[] {
  const variants: string[] = [];

  // 1. 原始标题
  variants.push(title);

  // 2. 去掉副标题
  const colonIndex = title.indexOf(":");
  if (colonIndex > 0) {
    variants.push(title.substring(0, colonIndex).trim());
  }

  // 3. 标题前半段
  const midIndex = Math.floor(title.length / 2);
  const firstHalf = title.substring(0, midIndex).trim();
  if (firstHalf.length > 10) {
    variants.push(firstHalf);
  }

  // 4. 核心关键词（去掉常见停用词）
  const stopWords = new Set([
    "a",
    "an",
    "the",
    "for",
    "with",
    "using",
    "based",
    "on",
    "via",
    "towards",
    "toward",
    "learning",
    "study",
    "approach",
    "method",
  ]);

  const words = title
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stopWords.has(w.toLowerCase()));

  if (words.length >= 3) {
    // 取前 5 个关键词
    const keywords = words.slice(0, 5).join(" ");
    variants.push(keywords);
  }

  // 去重
  return [...new Set(variants)];
}

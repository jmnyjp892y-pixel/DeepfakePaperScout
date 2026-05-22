"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import ResultSummary, { type FilterTab } from "@/components/ResultSummary";
import PaperCard from "@/components/PaperCard";
import PaperDetailModal from "@/components/PaperDetailModal";
import SynthesisPanel from "@/components/SynthesisPanel";
import { mockPapers } from "@/data/mockPapers";
import { getSearchCriteria, type SearchCriteria } from "@/lib/storage";
import type { Paper, PaperLabel, PaperSynthesis } from "@/types/paper";

const DEFAULT_CRITERIA: SearchCriteria = {
  researchField: "Deepfake Detection",
  keywords: ["spatial frequency fusion"],
  startYear: "2020",
  endYear: "2025",
  detailDescription: "",
  abstractText: "",
};

function filterPapers(papers: Paper[], tab: FilterTab): Paper[] {
  if (tab === "strong") return papers.filter((p) => p.label === "strong");
  if (tab === "extended") return papers.filter((p) => p.label === "extended");
  return papers;
}

/**
 * 生成查询 ID：Q-时间戳 - 随机短码
 */
function generateQueryId(): string {
  const timestamp = Date.now();
  const shortCode = Math.random().toString(36).substring(2, 7);
  return `Q-${timestamp}-${shortCode}`;
}

export default function ResultsPage() {
  const [criteria, setCriteria] = useState<SearchCriteria>(DEFAULT_CRITERIA);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [selectedPaper, setSelectedPaper] = useState<Paper | null>(null);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiLoading, setAiLoading] = useState(false);
  const [synthesisLoading, setSynthesisLoading] = useState(false);
  const [synthesis, setSynthesis] = useState<PaperSynthesis | null>(null);
  const [dataSource, setDataSource] = useState<"本地 PDF 论文库" | "本地模拟数据" | "AI 相关性判断结果">("本地 PDF 论文库");
  const [warningMessage, setWarningMessage] = useState<string | null>(null);

  // 防止重复记录日志
  const hasLoggedRef = useRef(false);

  // 调试信息状态
  const [debugInfo, setDebugInfo] = useState<{
    lastApiUrl: string;
    requestKeywords: string;
    localStorageSearchConditions: string | null;
    apiPapersCount: number;
    resolvedPapersCount: number;
    filteredPapersCount: number;
    activeTab: string;
    dataSource: string;
    warningMessage: string | null;
    firstPaperTitle: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;

    // 读取 localStorage
    const saved = getSearchCriteria();
    const localStorageJson = saved ? JSON.stringify(saved) : null;

    console.log("[results] localStorage search conditions:", localStorageJson);

    // 确保 activeCriteria 始终有有效的 keywords
    let activeCriteria: SearchCriteria;
    if (saved && Array.isArray(saved.keywords) && saved.keywords.length > 0) {
      activeCriteria = saved;
      setCriteria(saved);
    } else {
      activeCriteria = DEFAULT_CRITERIA;
    }

    const requestKeywords = activeCriteria.keywords.join(" ");
    console.log("[results] request keywords:", requestKeywords);

    const params = new URLSearchParams({
      keywords: requestKeywords,
      ...(activeCriteria.detailDescription && {
        detailDescription: activeCriteria.detailDescription,
      }),
      ...(activeCriteria.startYear && { startYear: activeCriteria.startYear }),
      ...(activeCriteria.endYear && { endYear: activeCriteria.endYear }),
      maxResults: "50",
    });

    const apiUrl = `/api/local-papers/search?${params.toString()}`;
    console.log("[results] apiUrl:", apiUrl);

    async function fetchPapers() {
      setLoading(true);
      setAiLoading(false);
      setWarningMessage(null);
      hasLoggedRef.current = false; // 重置日志标志

      // 生成 queryId
      const currentQueryId = generateQueryId();

      let aiLatencyMs = 0;
      let aiResultCount = 0;
      let notRecommendedCount = 0;
      let fallbackType: "none" | "ai_to_local" | "ai_timeout_to_local" | "local_to_mock" | "error_to_mock" = "none";
      let errorMessage = "";

      try {
        // 第一阶段：本地检索
        const response = await fetch(apiUrl);
        console.log("[results] response status:", response.status);

        const data = await response.json();
        console.log("[results] raw api data:", data);
        console.log("[results] data.papers:", data?.papers);
        console.log("[results] data.papers length:", Array.isArray(data?.papers) ? data.papers.length : "not array");

        if (cancelled) return;

        const apiPapersCount = Array.isArray(data?.papers) ? data.papers.length : 0;

        // 核心逻辑：只有 papers.length > 0 且无 fallback 标志时才用本地结果
        let localPapers: Paper[];
        let localDataSource: "本地 PDF 论文库" | "本地模拟数据" = "本地 PDF 论文库";
        let localWarningMessage: string | null = null;

        if (
          apiPapersCount > 0 &&
          data.shouldFallbackToMock !== true &&
          !data.error
        ) {
          // 使用 API 返回的论文
          localPapers = data.papers;
          localDataSource = "本地 PDF 论文库";
          console.log("[results] using local papers:", localPapers.length);
        } else {
          // 回退到 mockPapers
          localPapers = mockPapers;
          localDataSource = "本地模拟数据";
          localWarningMessage = data.errorDetail || data.message || "未在本地 PDF 论文库中找到匹配论文，当前展示本地模拟数据。";
          console.log("[results] fallback to mockPapers, reason:", data.shouldFallbackToMock || data.error || "empty papers");
          fallbackType = data.error ? "error_to_mock" : "local_to_mock";
          if (data.error || data.errorDetail) {
            errorMessage = data.errorDetail || data.message || "本地检索失败";
          }
        }

        // 先展示本地检索结果，避免 AI relevance / synthesis 慢导致页面一直停留在 loading
        if (!cancelled) {
          setPapers(localPapers);
          setDataSource(localDataSource);
          setWarningMessage(localWarningMessage);
          setLoading(false);

          const filteredLocalForDebug = filterPapers(localPapers, activeTab);
          setDebugInfo({
            lastApiUrl: apiUrl,
            requestKeywords,
            localStorageSearchConditions: localStorageJson,
            apiPapersCount,
            resolvedPapersCount: localPapers.length,
            filteredPapersCount: filteredLocalForDebug.length,
            activeTab,
            dataSource: localDataSource,
            warningMessage: localWarningMessage,
            firstPaperTitle: localPapers[0]?.title || "(无)",
          });

          console.log("[results] local papers displayed first:", localPapers.length);
        }

        // 第二阶段：如果有本地检索结果，尝试调用 AI 相关性判断
        let finalPapers: Paper[];
        let finalDataSource: typeof dataSource = localDataSource;
        let finalWarningMessage: string | null = localWarningMessage;

        if (localPapers.length > 0 && localDataSource === "本地 PDF 论文库") {
          setAiLoading(true);
          const aiStartTime = Date.now();

          try {
            // 调用 AI 相关性判断
            const aiResponse = await fetch("/api/ai/relevance", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                keywords: requestKeywords,
                detailDescription: activeCriteria.detailDescription,
                abstractText: activeCriteria.abstractText,
                papers: localPapers.map(p => ({
                  id: p.id,
                  title: p.title,
                  abstractSnippet: (p as Paper & { abstractSnippet?: string }).abstractSnippet,
                  introSnippet: (p as Paper & { abstractSnippet?: string }).introSnippet,
                  sectionSnippets: (p as Paper & { sectionSnippets?: Paper["sectionSnippets"] }).sectionSnippets,
                })),
              }),
            });

            const aiData = await aiResponse.json();
            console.log("[results] AI response:", aiData);

            aiLatencyMs = Date.now() - aiStartTime;

            // 检查 AI 超时 fallback
            if (aiData.shouldFallbackToLocal === true && aiData.source === "ai-timeout-fallback") {
              // AI 超时：回退本地结果，不显示 0 篇
              finalPapers = localPapers;
              finalDataSource = localDataSource;
              finalWarningMessage = "AI 相关性判断超时，当前展示本地检索结果。";
              fallbackType = "ai_timeout_to_local";
              errorMessage = "QWEN_TIMEOUT";
              console.log("[results] AI 超时，回退本地结果");
            } else if (
              (aiData.source === "qwen" || aiData.source === "qwen_partial_fallback" || aiData.source === "qwen-partial-fallback") &&
              Array.isArray(aiData.results) &&
              aiData.results.length > 0
            ) {
              aiResultCount = aiData.results.length;

              // 统计 not_recommended 数量
              notRecommendedCount = aiData.results.filter(
                (r: { label: string }) => r.label === "not_recommended"
              ).length;

              // 合并 AI 结果到论文
              const aiResultsMap = new Map<string, { label: PaperLabel; relevanceReason: string; reviewCategory: string; supportedClaim: string; abstractRelevanceAnalysis?: Paper["abstractRelevanceAnalysis"]; sectionRelevanceAnalysis?: Paper["sectionRelevanceAnalysis"] }>(
                aiData.results.map((r: { id: string; label: PaperLabel; relevanceScore: number; relevanceReason: string; reviewCategory: string; supportedClaim: string; abstractRelevanceAnalysis?: Paper["abstractRelevanceAnalysis"]; sectionRelevanceAnalysis?: Paper["sectionRelevanceAnalysis"] }) => [r.id, { label: r.label, relevanceReason: r.relevanceReason, reviewCategory: r.reviewCategory, supportedClaim: r.supportedClaim, abstractRelevanceAnalysis: r.abstractRelevanceAnalysis, sectionRelevanceAnalysis: r.sectionRelevanceAnalysis }])
              );

              const mergedPapers: Paper[] = localPapers
                .map((paper) => {
                  const aiResult = aiResultsMap.get(paper.id);
                  if (!aiResult) {
                    return paper;
                  }
                  return {
                    ...paper,
                    label: aiResult.label === "not_recommended" ? "extended" : aiResult.label,
                    relevanceReason: aiResult.relevanceReason,
                    reviewCategory: aiResult.reviewCategory,
                    supportedClaim: aiResult.supportedClaim,
                    abstractRelevanceAnalysis: aiResult.abstractRelevanceAnalysis,
                    sectionRelevanceAnalysis: aiResult.sectionRelevanceAnalysis,
                  };
                })
                .filter((paper) => {
                  // 过滤掉 not_recommended 的论文
                  const aiResult = aiResultsMap.get(paper.id);
                  if (aiResult?.label === "not_recommended") {
                    return false;
                  }
                  return true;
                });

              // 调试日志：输出第一篇论文的相关性分析
              if (mergedPapers.length > 0) {
                console.log("[3B-2] first paper abstractRelevanceAnalysis:", mergedPapers[0]?.abstractRelevanceAnalysis);
                console.log("[3C-2] first paper sectionRelevanceAnalysis:", mergedPapers[0]?.sectionRelevanceAnalysis);
              }

              if (mergedPapers.length > 0) {
                finalPapers = mergedPapers;
                finalDataSource = "AI 相关性判断结果";
                finalWarningMessage = null;
                console.log("[results] AI 筛选后论文数量:", mergedPapers.length);
              } else {
                // AI 过滤后为 0，回退本地结果
                finalPapers = localPapers;
                finalDataSource = localDataSource;
                finalWarningMessage = "AI 未筛选出推荐论文，当前展示本地标题检索结果。";
                fallbackType = "ai_to_local";
                console.log("[results] AI 过滤后为 0，回退本地结果");
              }
            } else {
              // AI 返回空或格式异常，回退本地结果
              finalPapers = localPapers;
              finalDataSource = localDataSource;
              finalWarningMessage = aiData.message || "AI 相关性判断暂时不可用，当前展示本地标题检索结果。";
              fallbackType = "ai_to_local";
              console.log("[results] AI 返回空结果，回退本地");
            }
          } catch (aiError) {
            console.error("[results] AI 调用错误:", aiError);
            aiLatencyMs = Date.now() - aiStartTime;
            // AI 调用失败，回退本地结果
            finalPapers = localPapers;
            finalDataSource = localDataSource;
            finalWarningMessage = "AI 相关性判断暂时不可用，当前展示本地标题检索结果。";
            fallbackType = "ai_to_local";
            errorMessage = aiError instanceof Error ? aiError.message : "AI 调用失败";
          } finally {
            setAiLoading(false);
          }
        } else {
          // 没有本地检索结果或已经是 mock 数据，跳过 AI 判断
          finalPapers = localPapers;
          finalDataSource = localDataSource;
          finalWarningMessage = localWarningMessage;
        }

        // 更新状态
        setPapers(finalPapers);
        setDataSource(finalDataSource);
        setWarningMessage(finalWarningMessage);

        // 调用合成分析 API（在论文列表确定后）
        if (finalPapers.length > 0 && (finalDataSource === "本地 PDF 论文库" || finalDataSource === "AI 相关性判断结果")) {
          setSynthesisLoading(true);

          fetch("/api/ai/synthesis", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              keywords: requestKeywords,
              detailDescription: activeCriteria.detailDescription,
              abstractText: activeCriteria.abstractText,
              papers: finalPapers.map(p => ({
                id: p.id,
                title: p.title,
                year: p.year,
                label: p.label,
                relevanceReason: p.relevanceReason,
                reviewCategory: p.reviewCategory,
                supportedClaim: p.supportedClaim,
                abstractRelevanceAnalysis: p.abstractRelevanceAnalysis,
                sectionRelevanceAnalysis: p.sectionRelevanceAnalysis,
              })),
            }),
          })
            .then((res) => res.json())
            .then((data) => {
              console.log("[results] synthesis response:", data);
              if (data.source === "qwen" && data.synthesis) {
                setSynthesis(data.synthesis);
                console.log("[results] synthesis 生成成功");
              } else {
                console.log("[results] synthesis 返回空或 fallback");
                setSynthesis(null);
              }
            })
            .catch((err) => {
              console.error("[results] synthesis 调用错误:", err);
              setSynthesis(null);
            })
            .finally(() => {
              setSynthesisLoading(false);
            });
        } else {
          // 没有本地检索结果或已经是 mock 数据，跳过合成分析
          setSynthesis(null);
          setSynthesisLoading(false);
        }

        // 更新调试信息
        const filteredForDebug = filterPapers(finalPapers, activeTab);
        setDebugInfo({
          lastApiUrl: apiUrl,
          requestKeywords,
          localStorageSearchConditions: localStorageJson,
          apiPapersCount,
          resolvedPapersCount: finalPapers.length,
          filteredPapersCount: filteredForDebug.length,
          activeTab,
          dataSource: finalDataSource,
          warningMessage: finalWarningMessage,
          firstPaperTitle: finalPapers[0]?.title || "(无)",
        });

        console.log("[results] final state:", {
          papersCount: finalPapers.length,
          dataSource: finalDataSource,
          apiPapersCount,
        });

        // 记录日志（在最终数据确定后）
        if (!hasLoggedRef.current && !cancelled) {
          hasLoggedRef.current = true;

          const strongCount = finalPapers.filter((p) => p.label === "strong").length;
          const extendedCount = finalPapers.filter((p) => p.label === "extended").length;

          const logData = {
            queryId: currentQueryId,
            timestamp: new Date().toISOString(),
            keywords: requestKeywords,
            detailDescription: activeCriteria.detailDescription || "",
            abstractProvided: !!activeCriteria.abstractText,
            startYear: activeCriteria.startYear || "",
            endYear: activeCriteria.endYear || "",
            localCandidateCount: apiPapersCount,
            aiResultCount,
            strongCount,
            extendedCount,
            notRecommendedCount,
            finalDisplayCount: finalPapers.length,
            dataSource: finalDataSource,
            model: aiResultCount > 0 ? (process.env.QWEN_MODEL ?? "qwen-plus") : "none",
            latencyMs: aiLatencyMs,
            fallbackType,
            errorMessage,
          };

          console.log("[results] 发送日志:", logData);

          fetch("/api/logs/search", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(logData),
          }).catch((err) => {
            console.warn("[results] 日志记录失败:", err);
          });
        }

      } catch (error) {
        if (cancelled) return;
        console.error("[results] fetch error:", error);

        // 请求失败时回退 mockPapers
        setPapers(mockPapers);
        setDataSource("本地模拟数据");
        setWarningMessage("本地 PDF 论文库检索失败，当前展示本地模拟数据。");

        const filteredForDebug = filterPapers(mockPapers, activeTab);
        setDebugInfo({
          lastApiUrl: apiUrl,
          requestKeywords,
          localStorageSearchConditions: localStorageJson,
          apiPapersCount: 0,
          resolvedPapersCount: mockPapers.length,
          filteredPapersCount: filteredForDebug.length,
          activeTab,
          dataSource: "本地模拟数据",
          warningMessage: "本地 PDF 论文库检索失败，当前展示本地模拟数据。",
          firstPaperTitle: mockPapers[0]?.title || "(无)",
        });

        fallbackType = "error_to_mock";
        errorMessage = error instanceof Error ? error.message : "未知错误";

        // 记录日志
        if (!hasLoggedRef.current && !cancelled) {
          hasLoggedRef.current = true;

          const logData = {
            queryId: currentQueryId,
            timestamp: new Date().toISOString(),
            keywords: requestKeywords,
            detailDescription: activeCriteria.detailDescription || "",
            abstractProvided: !!activeCriteria.abstractText,
            startYear: activeCriteria.startYear || "",
            endYear: activeCriteria.endYear || "",
            localCandidateCount: 0,
            aiResultCount: 0,
            strongCount: 0,
            extendedCount: 0,
            notRecommendedCount: 0,
            finalDisplayCount: mockPapers.length,
            dataSource: "本地模拟数据" as const,
            model: "none" as const,
            latencyMs: 0,
            fallbackType,
            errorMessage,
          };

          console.log("[results] 发送错误日志:", logData);

          fetch("/api/logs/search", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(logData),
          }).catch((err) => {
            console.warn("[results] 日志记录失败:", err);
          });
        }

      } finally {
        if (!cancelled) {
          setLoading(false);
          setAiLoading(false);
        }
      }
    }

    fetchPapers();

    return () => {
      cancelled = true;
    };
  }, []);

  // 计算统计数量
  const strongCount = papers.filter((p) => p.label === "strong").length;
  const extendedCount = papers.filter((p) => p.label === "extended").length;

  const filteredPapers = useMemo(
    () => filterPapers(papers, activeTab),
    [papers, activeTab],
  );

  // 更新调试信息中的 filteredPapersCount
  useEffect(() => {
    if (debugInfo) {
      setDebugInfo(prev => prev ? {
        ...prev,
        filteredPapersCount: filteredPapers.length,
        activeTab,
        dataSource,
        warningMessage,
      } : null);
    }
  }, [filteredPapers.length, activeTab, dataSource, warningMessage]);

  console.log("[results] active tab:", activeTab);
  console.log("[results] filtered papers count:", filteredPapers.length);
  console.log("[results] first paper:", filteredPapers[0]?.title || null);

  const isDev = process.env.NODE_ENV === "development";

  return (
    <div className="min-h-screen bg-white">
      <Navbar />

      <main className="pt-14">
        <div className="mx-auto w-full max-w-7xl px-6 pb-12">
          <h1 className="pt-6 text-3xl font-semibold text-gray-900">结果</h1>

          {loading && (
            <p className="mt-4 text-base text-gray-600">
              正在检索本地 PDF 论文库...
            </p>
          )}

          {aiLoading && (
            <p className="mt-4 text-base text-blue-600">
              正在进行 AI 相关性判断...
            </p>
          )}

          {!loading && warningMessage && (
            <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-base text-amber-800">
              {warningMessage}
            </p>
          )}

          {!loading && (
            <p className="mt-4 text-base text-gray-500">
              数据来源：{dataSource}
            </p>
          )}

          {isDev && debugInfo && (
            <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 p-4 font-mono text-xs text-blue-900">
              <p className="mb-2 font-semibold">调试信息：</p>
              <p>API URL: {debugInfo.lastApiUrl}</p>
              <p>请求关键词：{debugInfo.requestKeywords}</p>
              <p>localStorage: {debugInfo.localStorageSearchConditions?.substring(0, 100) || "null"}</p>
              <p>API 返回数量：{debugInfo.apiPapersCount}</p>
              <p>最终展示数量：{debugInfo.resolvedPapersCount}</p>
              <p>筛选后数量：{debugInfo.filteredPapersCount}</p>
              <p>当前 Tab: {debugInfo.activeTab}</p>
              <p>数据来源：{debugInfo.dataSource}</p>
              <p>警告信息：{debugInfo.warningMessage || "(无)"}</p>
              <p>第一篇论文：{debugInfo.firstPaperTitle}</p>
            </div>
          )}

          <section className="mt-4 rounded-lg border border-gray-200 bg-white p-6">
            <h2 className="mb-3 text-base font-medium text-gray-500">
              检索条件
            </h2>
            <dl className="grid gap-3 text-base sm:grid-cols-2">
              <div>
                <dt className="text-gray-500">研究领域</dt>
                <dd className="mt-0.5 font-medium text-gray-900">
                  {criteria.researchField}
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">关键词</dt>
                <dd className="mt-0.5 font-medium text-gray-900">
                  {criteria.keywords.join(", ")}
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">年份范围</dt>
                <dd className="mt-0.5 font-medium text-gray-900">
                  {criteria.startYear} - {criteria.endYear}
                </dd>
              </div>
              {criteria.detailDescription.trim() && (
                <div className="sm:col-span-2">
                  <dt className="text-gray-500">细节描述</dt>
                  <dd className="mt-0.5 text-gray-900">
                    {criteria.detailDescription}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {!loading && (
            <>
              {/* AI 综合分析面板 */}
              <SynthesisPanel synthesis={synthesis} loading={synthesisLoading} />

              <ResultSummary
                activeTab={activeTab}
                onTabChange={setActiveTab}
                strongCount={strongCount}
                extendedCount={extendedCount}
                papers={filteredPapers}
              />

              <div className="space-y-8 pt-6">
                {filteredPapers.map((paper) => (
                  <PaperCard
                    key={paper.id}
                    paper={paper}
                    onViewDetail={setSelectedPaper}
                  />
                ))}

                <div className="flex justify-center pb-4">
                  <Link
                    href="/"
                    className="rounded-md bg-blue-900 px-8 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800"
                  >
                    返回搜索页
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {selectedPaper && (
        <PaperDetailModal
          paper={selectedPaper}
          onClose={() => setSelectedPaper(null)}
        />
      )}
    </div>
  );
}

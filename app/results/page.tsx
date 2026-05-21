"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import ResultSummary, { type FilterTab } from "@/components/ResultSummary";
import PaperCard from "@/components/PaperCard";
import PaperDetailModal from "@/components/PaperDetailModal";
import { mockPapers } from "@/data/mockPapers";
import { getSearchCriteria, type SearchCriteria } from "@/lib/storage";
import type { Paper } from "@/types/paper";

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

export default function ResultsPage() {
  const [criteria, setCriteria] = useState<SearchCriteria>(DEFAULT_CRITERIA);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [selectedPaper, setSelectedPaper] = useState<Paper | null>(null);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState<"本地 PDF 论文库" | "本地模拟数据">("本地 PDF 论文库");
  const [warningMessage, setWarningMessage] = useState<string | null>(null);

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
      maxResults: "20",
    });

    const apiUrl = `/api/local-papers/search?${params.toString()}`;
    console.log("[results] apiUrl:", apiUrl);

    async function fetchPapers() {
      setLoading(true);
      setWarningMessage(null);

      try {
        const response = await fetch(apiUrl);
        console.log("[results] response status:", response.status);

        const data = await response.json();
        console.log("[results] raw api data:", data);
        console.log("[results] data.papers:", data?.papers);
        console.log("[results] data.papers length:", Array.isArray(data?.papers) ? data.papers.length : "not array");

        if (cancelled) return;

        const apiPapersCount = Array.isArray(data?.papers) ? data.papers.length : 0;

        // 核心逻辑：只有 papers.length > 0 且无 fallback 标志时才用本地结果
        let resolvedPapers: Paper[];
        let resolvedDataSource: "本地 PDF 论文库" | "本地模拟数据";
        let resolvedWarningMessage: string | null = null;

        if (
          apiPapersCount > 0 &&
          data.shouldFallbackToMock !== true &&
          !data.error
        ) {
          // 使用 API 返回的论文
          resolvedPapers = data.papers;
          resolvedDataSource = "本地 PDF 论文库";
          console.log("[results] using local papers:", resolvedPapers.length);
        } else {
          // 回退到 mockPapers
          resolvedPapers = mockPapers;
          resolvedDataSource = "本地模拟数据";
          resolvedWarningMessage = data.errorDetail || data.message || "未在本地 PDF 论文库中找到匹配论文，当前展示本地模拟数据。";
          console.log("[results] fallback to mockPapers, reason:", data.shouldFallbackToMock || data.error || "empty papers");
        }

        // 更新状态
        setPapers(resolvedPapers);
        setDataSource(resolvedDataSource);
        setWarningMessage(resolvedWarningMessage);

        // 更新调试信息
        const filteredForDebug = filterPapers(resolvedPapers, activeTab);
        setDebugInfo({
          lastApiUrl: apiUrl,
          requestKeywords,
          localStorageSearchConditions: localStorageJson,
          apiPapersCount,
          resolvedPapersCount: resolvedPapers.length,
          filteredPapersCount: filteredForDebug.length,
          activeTab,
          dataSource: resolvedDataSource,
          warningMessage: resolvedWarningMessage,
          firstPaperTitle: resolvedPapers[0]?.title || "(无)",
        });

        console.log("[results] final state:", {
          papersCount: resolvedPapers.length,
          dataSource: resolvedDataSource,
          apiPapersCount,
        });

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

      } finally {
        if (!cancelled) {
          setLoading(false);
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

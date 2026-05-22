"use client";

import { useEffect } from "react";
import type { Paper } from "@/types/paper";

interface PaperDetailModalProps {
  paper: Paper;
  onClose: () => void;
}

export default function PaperDetailModal({
  paper,
  onClose,
}: PaperDetailModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const labelClass =
    paper.label === "strong"
      ? "bg-blue-900 text-white"
      : "bg-gray-100 text-gray-700";

  const labelText = paper.label === "strong" ? "强相关" : "扩展阅读";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="paper-detail-title"
    >
      <div
        className="relative max-h-[85vh] w-full max-w-4xl overflow-y-auto rounded-lg bg-white p-10 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 flex h-10 w-10 items-center justify-center rounded-md text-xl text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
          aria-label="关闭"
        >
          ✕
        </button>

        <div className="pr-10">
          <div className="flex items-start justify-between gap-6">
            <h2
              id="paper-detail-title"
              className="text-2xl font-bold leading-snug text-gray-900"
            >
              {paper.title}
            </h2>
            <span
              className={`shrink-0 rounded px-3 py-1.5 text-sm font-medium ${labelClass}`}
            >
              {labelText}
            </span>
          </div>

          <p className="mt-4 text-base text-gray-600">
            年份：{paper.year}
          </p>

          <a
            href={paper.arxivLink}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-block text-base text-blue-900 hover:underline"
          >
            打开论文 PDF
          </a>

          <div className="mt-8 space-y-6">
            {/* 摘要级相关性分析 */}
            <div className="rounded-lg bg-blue-50 px-5 py-4">
              <p className="text-sm font-medium text-blue-900">摘要级相关性分析</p>
              {paper.abstractRelevanceAnalysis ? (
                <div className="mt-3 space-y-3 text-sm leading-relaxed text-gray-700">
                  <div>
                    <span className="font-medium text-gray-900">用户诉求：</span>
                    <span>{paper.abstractRelevanceAnalysis.userNeed || "暂未生成"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">摘要内容：</span>
                    <span>{paper.abstractRelevanceAnalysis.abstractSummary || "暂未生成"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">匹配点：</span>
                    <span>{paper.abstractRelevanceAnalysis.matchPoints || "暂未生成"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">不足点：</span>
                    <span>{paper.abstractRelevanceAnalysis.limitations || "暂未生成"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">最终标签：</span>
                    <span>{paper.abstractRelevanceAnalysis.finalLabelReason || "暂未生成"}</span>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-gray-600">
                  摘要级相关性分析暂未生成。
                </p>
              )}
            </div>

            {/* 局部章节片段（3C-1 提取结果） */}
            <div className="rounded-lg bg-green-50 px-5 py-4">
              <p className="text-sm font-medium text-green-900">局部章节片段（3C-1 提取结果）</p>
              {paper.sectionSnippets ? (
                <div className="mt-3 space-y-4 text-sm leading-relaxed text-gray-700">
                  {paper.sectionSnippets.methodSnippet && (
                    <div>
                      <span className="font-medium text-gray-900">方法片段：</span>
                      <p className="mt-1 text-gray-700">
                        {paper.sectionSnippets.methodSnippet.length > 600
                          ? paper.sectionSnippets.methodSnippet.slice(0, 600) + "..."
                          : paper.sectionSnippets.methodSnippet}
                      </p>
                    </div>
                  )}
                  {paper.sectionSnippets.experimentSnippet && (
                    <div>
                      <span className="font-medium text-gray-900">实验片段：</span>
                      <p className="mt-1 text-gray-700">
                        {paper.sectionSnippets.experimentSnippet.length > 600
                          ? paper.sectionSnippets.experimentSnippet.slice(0, 600) + "..."
                          : paper.sectionSnippets.experimentSnippet}
                      </p>
                    </div>
                  )}
                  {paper.sectionSnippets.datasetSnippet && (
                    <div>
                      <span className="font-medium text-gray-900">数据集片段：</span>
                      <p className="mt-1 text-gray-700">
                        {paper.sectionSnippets.datasetSnippet.length > 600
                          ? paper.sectionSnippets.datasetSnippet.slice(0, 600) + "..."
                          : paper.sectionSnippets.datasetSnippet}
                      </p>
                    </div>
                  )}
                  {paper.sectionSnippets.ablationSnippet && (
                    <div>
                      <span className="font-medium text-gray-900">消融片段：</span>
                      <p className="mt-1 text-gray-700">
                        {paper.sectionSnippets.ablationSnippet.length > 600
                          ? paper.sectionSnippets.ablationSnippet.slice(0, 600) + "..."
                          : paper.sectionSnippets.ablationSnippet}
                      </p>
                    </div>
                  )}
                  {paper.sectionSnippets.generalizationSnippet && (
                    <div>
                      <span className="font-medium text-gray-900">泛化片段：</span>
                      <p className="mt-1 text-gray-700">
                        {paper.sectionSnippets.generalizationSnippet.length > 600
                          ? paper.sectionSnippets.generalizationSnippet.slice(0, 600) + "..."
                          : paper.sectionSnippets.generalizationSnippet}
                      </p>
                    </div>
                  )}
                  {paper.sectionSnippets.spatialFrequencySnippet && (
                    <div>
                      <span className="font-medium text-gray-900">空间/频域片段：</span>
                      <p className="mt-1 text-gray-700">
                        {paper.sectionSnippets.spatialFrequencySnippet.length > 600
                          ? paper.sectionSnippets.spatialFrequencySnippet.slice(0, 600) + "..."
                          : paper.sectionSnippets.spatialFrequencySnippet}
                      </p>
                    </div>
                  )}
                  {!paper.sectionSnippets.methodSnippet &&
                    !paper.sectionSnippets.experimentSnippet &&
                    !paper.sectionSnippets.datasetSnippet &&
                    !paper.sectionSnippets.ablationSnippet &&
                    !paper.sectionSnippets.generalizationSnippet &&
                    !paper.sectionSnippets.spatialFrequencySnippet && (
                    <p className="mt-2 text-gray-600">
                      暂未提取到局部章节片段。
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-gray-600">
                  暂未提取到局部章节片段。
                </p>
              )}
            </div>

            {/* 局部章节证据分析（3C-2 AI 判断） */}
            <div className="rounded-lg bg-purple-50 px-5 py-4">
              <p className="text-sm font-medium text-purple-900">局部章节证据分析（3C-2 AI 判断）</p>
              {paper.sectionRelevanceAnalysis ? (
                <div className="mt-3 space-y-3 text-sm leading-relaxed text-gray-700">
                  <div>
                    <span className="font-medium text-gray-900">用户诉求：</span>
                    <span>{paper.sectionRelevanceAnalysis.userNeed || "暂未生成"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">证据级别：</span>
                    <span className="font-medium text-purple-700">{paper.sectionRelevanceAnalysis.evidenceLevel || "未指定"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">匹配章节：</span>
                    <span>{paper.sectionRelevanceAnalysis.matchedSections?.join("、") || "无"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">证据总结：</span>
                    <span>{paper.sectionRelevanceAnalysis.evidenceSummary || "暂未生成"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">匹配点：</span>
                    <span>{paper.sectionRelevanceAnalysis.matchPoints || "暂未生成"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">不足点：</span>
                    <span>{paper.sectionRelevanceAnalysis.limitations || "暂未生成"}</span>
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">最终决策：</span>
                    <span>{paper.sectionRelevanceAnalysis.finalDecision || "暂未生成"}</span>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-gray-600">
                  局部章节证据分析暂未生成。
                </p>
              )}
            </div>

            <div>
              <p className="text-sm font-medium text-gray-500">推荐理由</p>
              <p className="mt-2 text-base leading-7 text-gray-800">
                {paper.relevanceReason}
              </p>
            </div>

            <div>
              <p className="text-sm font-medium text-gray-500">综述分类</p>
              <p className="mt-2 text-base leading-7 text-gray-800">
                {paper.reviewCategory}
              </p>
            </div>

            <div>
              <p className="text-sm font-medium text-gray-500">可支撑观点</p>
              <p className="mt-2 text-base leading-7 text-gray-800">
                {paper.supportedClaim}
              </p>
            </div>

            <div className="rounded-md bg-gray-50 px-5 py-4">
              <p className="text-sm font-medium text-gray-500">参考文献格式</p>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">
                {paper.citation}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

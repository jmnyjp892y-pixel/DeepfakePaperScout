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
            <div>
              <p className="text-sm font-medium tracking-wide text-gray-500 uppercase">
                摘要
              </p>
              <p className="mt-2 text-base leading-7 text-gray-800">
                {paper.abstract === "Local PDF file. Abstract extraction is not enabled in this version."
                  ? "当前版本暂未提取 PDF 摘要，后续可接入大模型自动生成摘要与相关性判断。"
                  : paper.abstract}
              </p>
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

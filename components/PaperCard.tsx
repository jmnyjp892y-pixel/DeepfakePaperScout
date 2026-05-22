import type { Paper } from "@/types/paper";

interface PaperCardProps {
  paper: Paper;
  onViewDetail: (paper: Paper) => void;
}

export default function PaperCard({ paper, onViewDetail }: PaperCardProps) {
  const labelClass =
    paper.label === "strong"
      ? "bg-blue-900 text-white"
      : "bg-gray-100 text-gray-700";

  const labelText = paper.label === "strong" ? "强相关" : "扩展阅读";

  return (
    <article className="rounded-lg border border-gray-200 bg-white p-8">
      <div className="flex items-start justify-between gap-6">
        <button
          type="button"
          onClick={() => onViewDetail(paper)}
          className="text-left text-xl font-bold leading-snug text-gray-900 transition-colors hover:text-blue-900"
        >
          {paper.title}
        </button>
        <div className="flex shrink-0 items-center gap-4">
          <span
            className={`rounded px-3 py-1.5 text-sm font-medium ${labelClass}`}
          >
            {labelText}
          </span>
          <button
            type="button"
            onClick={() => onViewDetail(paper)}
            className="rounded-md border border-blue-900 px-4 py-2 text-sm font-medium text-blue-900 transition-colors hover:bg-blue-50"
          >
            查看详情
          </button>
        </div>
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

      {/* 摘要级相关性分析 */}
      <div className="mt-5 rounded-lg bg-blue-50 px-5 py-4">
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

      <div className="mt-6 space-y-5">
        <div>
          <p className="text-sm font-medium text-gray-500">推荐理由</p>
          <p className="mt-1.5 text-base leading-7 text-gray-800">
            {paper.relevanceReason}
          </p>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-500">综述分类</p>
          <p className="mt-1.5 text-base leading-7 text-gray-800">
            {paper.reviewCategory}
          </p>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-500">可支撑观点</p>
          <p className="mt-1.5 text-base leading-7 text-gray-800">
            {paper.supportedClaim}
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-md bg-gray-50 px-5 py-4">
        <p className="text-sm leading-relaxed text-gray-600">{paper.citation}</p>
      </div>
    </article>
  );
}

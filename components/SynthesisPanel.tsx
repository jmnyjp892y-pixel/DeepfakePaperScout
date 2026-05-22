import type { PaperSynthesis } from "@/types/paper";

interface SynthesisPanelProps {
  synthesis: PaperSynthesis | null;
  loading: boolean;
}

export default function SynthesisPanel({
  synthesis,
  loading,
}: SynthesisPanelProps) {
  if (loading) {
    return (
      <section className="rounded-lg border border-blue-200 bg-blue-50 p-6">
        <h2 className="text-lg font-medium text-blue-900">
          AI 综合分析
        </h2>
        <p className="mt-3 text-sm text-blue-700">
          正在生成 AI 综合分析...
        </p>
      </section>
    );
  }

  if (!synthesis) {
    return (
      <section className="rounded-lg border border-gray-200 bg-gray-50 p-6">
        <h2 className="text-lg font-medium text-gray-700">
          AI 综合分析
        </h2>
        <p className="mt-3 text-sm text-gray-600">
          AI 综合分析暂不可用。
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-purple-200 bg-purple-50 p-6">
      <h2 className="text-lg font-medium text-purple-900">
        AI 综合分析
      </h2>

      <div className="mt-4 space-y-6">
        {/* 整体总结 */}
        <div>
          <h3 className="text-sm font-medium text-purple-900">整体总结</h3>
          <p className="mt-2 text-sm leading-relaxed text-gray-800">
            {synthesis.overallSummary}
          </p>
        </div>

        {/* 主要研究方向 */}
        <div>
          <h3 className="text-sm font-medium text-purple-900">主要研究方向</h3>
          <div className="mt-2 space-y-3">
            {synthesis.researchDirections.map((direction, idx) => (
              <div
                key={`${direction.name}-${idx}`}
                className="rounded-md border border-purple-100 bg-white p-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-medium text-gray-900">
                    {direction.name}
                  </h4>
                  <span className="text-xs text-gray-500">
                    {direction.paperIds.length} 篇论文
                  </span>
                </div>
                <p className="mt-1 text-sm text-gray-700">
                  {direction.summary}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {direction.paperIds.map((id) => (
                    <span
                      key={id}
                      className="rounded bg-purple-100 px-2 py-0.5 text-xs text-purple-700"
                    >
                      {id}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {synthesis.researchDirections.length === 0 && (
              <p className="text-sm text-gray-600">
                暂未划分研究方向。
              </p>
            )}
          </div>
        </div>

        {/* 优先阅读列表 */}
        <div>
          <h3 className="text-sm font-medium text-purple-900">优先阅读</h3>
          <div className="mt-2 space-y-2">
            {synthesis.priorityReadingList.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-3 rounded-md border border-purple-100 bg-white p-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-100 text-xs font-medium text-purple-700">
                  {item.priority}
                </span>
                <div className="flex-1">
                  <h4 className="text-sm font-medium text-gray-900">
                    {item.title}
                  </h4>
                  <p className="mt-1 text-sm text-gray-700">
                    {item.reason}
                  </p>
                </div>
              </div>
            ))}
            {synthesis.priorityReadingList.length === 0 && (
              <p className="text-sm text-gray-600">
                暂未生成优先阅读建议。
              </p>
            )}
          </div>
        </div>

        {/* 当前不足 */}
        <div>
          <h3 className="text-sm font-medium text-purple-900">当前不足</h3>
          <p className="mt-2 text-sm leading-relaxed text-gray-800">
            {synthesis.limitations}
          </p>
        </div>

        {/* 下一步建议 */}
        <div>
          <h3 className="text-sm font-medium text-purple-900">下一步建议</h3>
          <p className="mt-2 text-sm leading-relaxed text-gray-800">
            {synthesis.nextSteps}
          </p>
        </div>

        {/* 论文对比矩阵 */}
        {synthesis.comparisonMatrix && synthesis.comparisonMatrix.length > 0 && (
          <div>
            <h3 className="text-sm font-medium text-purple-900">论文对比矩阵</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead>
                  <tr className="border-b border-purple-200">
                    <th className="px-2 py-2 text-left font-medium text-purple-900">论文</th>
                    <th className="px-2 py-2 text-left font-medium text-purple-900">方法类型</th>
                    <th className="px-2 py-2 text-left font-medium text-purple-900">空间证据</th>
                    <th className="px-2 py-2 text-left font-medium text-purple-900">频域证据</th>
                    <th className="px-2 py-2 text-left font-medium text-purple-900">融合证据</th>
                    <th className="px-2 py-2 text-left font-medium text-purple-900">实验/数据集</th>
                    <th className="px-2 py-2 text-left font-medium text-purple-900">泛化证据</th>
                    <th className="px-2 py-2 text-left font-medium text-purple-900">不足</th>
                    <th className="px-2 py-2 text-left font-medium text-purple-900">推荐</th>
                  </tr>
                </thead>
                <tbody>
                  {synthesis.comparisonMatrix.map((item) => (
                    <tr key={item.id} className="border-b border-purple-100">
                      <td className="px-2 py-2 font-medium text-gray-900">{item.title}</td>
                      <td className="px-2 py-2 text-gray-700">{item.methodType}</td>
                      <td className="px-2 py-2 text-gray-700">{item.spatialEvidence}</td>
                      <td className="px-2 py-2 text-gray-700">{item.frequencyEvidence}</td>
                      <td className="px-2 py-2 text-gray-700">{item.fusionEvidence}</td>
                      <td className="px-2 py-2 text-gray-700">
                        {item.experimentEvidence !== "未找到明确证据" || item.datasetEvidence !== "未找到明确证据" ? (
                          <>
                            {item.experimentEvidence !== "未找到明确证据" && <div className="text-gray-700">实验：{item.experimentEvidence}</div>}
                            {item.datasetEvidence !== "未找到明确证据" && <div className="text-gray-700">数据集：{item.datasetEvidence}</div>}
                          </>
                        ) : (
                          <span className="text-gray-500">未找到明确证据</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-gray-700">{item.generalizationEvidence}</td>
                      <td className="px-2 py-2 text-gray-700">{item.limitation}</td>
                      <td className="px-2 py-2">
                        <span className={`rounded px-2 py-0.5 text-xs ${
                          item.recommendation === "strong" ? "bg-green-100 text-green-700" :
                          item.recommendation === "extended" ? "bg-yellow-100 text-yellow-700" :
                          "bg-gray-100 text-gray-600"
                        }`}>
                          {item.recommendation === "strong" ? "强相关" :
                           item.recommendation === "extended" ? "扩展阅读" : "不推荐"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 综述写作大纲 */}
        {synthesis.reviewOutline && synthesis.reviewOutline.length > 0 && (
          <div>
            <h3 className="text-sm font-medium text-purple-900">综述写作大纲</h3>
            <div className="mt-2 space-y-4">
              {synthesis.reviewOutline.map((outline, idx) => (
                <div
                  key={`${outline.sectionTitle}-${idx}`}
                  className="rounded-md border border-purple-100 bg-white p-4"
                >
                  <div className="flex items-start justify-between">
                    <h4 className="text-sm font-medium text-gray-900">
                      {outline.sectionTitle}
                    </h4>
                    <div className="flex flex-wrap gap-1">
                      {outline.paperIds.map((id) => (
                        <span
                          key={id}
                          className="rounded bg-purple-100 px-2 py-0.5 text-xs text-purple-700"
                        >
                          {id}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 space-y-2 text-sm text-gray-700">
                    <div>
                      <span className="font-medium text-gray-900">小节目标：</span>
                      <span>{outline.sectionGoal}</span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-900">核心观点：</span>
                      <span>{outline.keyArgument}</span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-900">写作建议：</span>
                      <span>{outline.writingSuggestion}</span>
                    </div>
                  </div>
                </div>
              ))}
              {synthesis.reviewOutline.length === 0 && (
                <p className="text-sm text-gray-600">
                  暂未生成综述写作大纲。
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

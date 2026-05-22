import * as fs from "fs";
import * as path from "path";

export interface SearchLog {
  queryId: string;
  timestamp: string;
  keywords: string;
  detailDescription: string;
  abstractProvided: boolean;
  startYear: string;
  endYear: string;
  localCandidateCount: number;
  aiResultCount: number;
  strongCount: number;
  extendedCount: number;
  notRecommendedCount: number;
  finalDisplayCount: number;
  dataSource: "AI 相关性判断结果" | "本地 PDF 论文库" | "本地模拟数据";
  model: "qwen-plus" | "none";
  latencyMs: number;
  fallbackType: "none" | "ai_to_local" | "local_to_mock" | "error_to_mock";
  errorMessage: string;
}

const LOG_FILE_PATH = path.join(process.cwd(), "logs", "search-events.jsonl");

/**
 * 追加搜索日志到 JSONL 文件
 * 如果 logs 文件夹不存在则自动创建
 * 如果写入失败只在终端输出 warning，不影响主流程
 */
export async function appendSearchLog(log: SearchLog): Promise<void> {
  const logsDir = path.dirname(LOG_FILE_PATH);

  try {
    // 确保 logs 目录存在
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }

    // 追加一行 JSONL
    const line = JSON.stringify(log) + "\n";
    fs.appendFileSync(LOG_FILE_PATH, line, "utf-8");
  } catch (error) {
    // 写入失败只输出 warning，不影响主流程
    console.warn("[searchLogger] 写入日志失败:", error);
  }
}

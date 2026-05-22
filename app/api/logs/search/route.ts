import { NextRequest, NextResponse } from "next/server";
import { appendSearchLog, type SearchLog } from "@/lib/searchLogger";

/**
 * POST /api/logs/search
 *
 * 记录一次搜索事件日志
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const log: SearchLog = body as SearchLog;

    // 基本验证
    if (!log.queryId || !log.timestamp) {
      return NextResponse.json(
        { error: "缺少必填字段" },
        { status: 400 }
      );
    }

    // 异步写入日志，不等待完成
    appendSearchLog(log).catch((err) => {
      console.error("[logs/search] appendSearchLog 错误:", err);
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[logs/search] 错误:", error);

    // 日志写入失败不影响主流程，仍返回成功
    return NextResponse.json({ success: true, warning: "日志记录失败" });
  }
}

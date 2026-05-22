import * as fs from "fs";
import * as path from "path";

/**
 * 提取 PDF 前几页的文本
 * 只在服务端执行，不用于前端
 */

interface ExtractPdfFirstPagesParams {
  filePath: string;
  maxPages?: number;
}

interface ExtractPdfFirstPagesResult {
  text: string;
  pageCountExtracted: number;
}

/**
 * 从 PDF 中提取前 N 页文本
 *
 * @param params.filePath - PDF 文件路径（绝对路径）
 * @param params.maxPages - 最大提取页数，默认 3 页
 * @returns 提取的文本和实际提取页数
 * @throws 当 PDF 解析失败时抛出错误
 */
export async function extractPdfFirstPages(
  params: ExtractPdfFirstPagesParams
): Promise<ExtractPdfFirstPagesResult> {
  const { filePath, maxPages = 3 } = params;

  // 动态导入 pdf-parse，只在服务端可用
  let pdf: typeof import("pdf-parse");
  try {
    pdf = await import("pdf-parse");
  } catch (importError) {
    console.error("[pdf] pdf-parse 模块未安装:", importError);
    throw new Error("PDF 解析模块未安装，请先运行 npm install pdf-parse");
  }

  // 检查文件是否存在
  if (!fs.existsSync(filePath)) {
    throw new Error(`PDF 文件不存在：${filePath}`);
  }

  try {
    // 读取 PDF 文件
    const pdfBuffer = fs.readFileSync(filePath);

    // 解析 PDF
    const data = await pdf.default(pdfBuffer, {
      maxPagesToParse: maxPages,
    });

    return {
      text: data.text,
      pageCountExtracted: data.numpages || 1,
    };
  } catch (error) {
    console.error("[pdf] PDF 解析失败:", error);
    throw new Error(
      `PDF 解析失败：${error instanceof Error ? error.message : "未知错误"}`
    );
  }
}

/**
 * 从 public/paper/ 目录加载 PDF
 *
 * @param fileName - PDF 文件名，如 "P001.pdf"
 * @param maxPages - 最大提取页数
 * @returns 提取的文本
 */
export async function extractPdfFromPublic(
  fileName: string,
  maxPages: number = 3
): Promise<ExtractPdfFirstPagesResult> {
  const pdfPath = path.join(process.cwd(), "public", "paper", fileName);
  return extractPdfFirstPages({
    filePath: pdfPath,
    maxPages,
  });
}

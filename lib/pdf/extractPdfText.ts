import * as fs from "fs";
import * as path from "path";

/**
 * 提取 PDF 文本（支持指定最大页数）
 * 只在服务端执行，不用于前端
 */

interface ExtractPdfTextParams {
  filePath: string;
  maxPages?: number;
}

export interface ExtractPdfTextResult {
  text: string;
  totalPages?: number;
  extractedPages?: number;
}

/**
 * 从 PDF 中提取文本（最多 N 页）
 *
 * @param params.filePath - PDF 文件路径（绝对路径）
 * @param params.maxPages - 最大提取页数，默认 20 页
 * @returns 提取的文本、总页数和实际提取页数
 * @throws 当 PDF 解析失败时抛出错误
 */
export async function extractPdfText(
  params: ExtractPdfTextParams
): Promise<ExtractPdfTextResult> {
  const { filePath, maxPages = 20 } = params;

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

    // 归一化文本：合并多余空格、去掉连续换行
    const normalizedText = normalizePdfText(data.text);

    return {
      text: normalizedText,
      totalPages: data.numpages || 1,
      extractedPages: data.numpages || 1,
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
 * @param maxPages - 最大提取页数，默认 20 页
 * @returns 提取的文本
 */
export async function extractPdfTextFromPublic(
  fileName: string,
  maxPages: number = 20
): Promise<ExtractPdfTextResult> {
  const pdfPath = path.join(process.cwd(), "public", "paper", fileName);
  return extractPdfText({
    filePath: pdfPath,
    maxPages,
  });
}

/**
 * 归一化 PDF 文本
 * - 合并多余空格
 * - 去掉连续换行
 * - 保留基本英文内容
 */
function normalizePdfText(text: string): string {
  if (!text || !text.trim()) {
    return "";
  }

  // 1. 将多个连续空白字符替换为单个空格
  let normalized = text.replace(/[ \t]+/g, " ");

  // 2. 将多个连续换行替换为双换行（段落分隔）
  normalized = normalized.replace(/\n\s*\n/g, "\n\n");

  // 3. 去掉行首行尾空格
  normalized = normalized
    .split("\n")
    .map((line) => line.trim())
    .join("\n");

  // 4. 去掉 3 个以上连续换行
  normalized = normalized.replace(/\n{3,}/g, "\n\n");

  return normalized.trim();
}

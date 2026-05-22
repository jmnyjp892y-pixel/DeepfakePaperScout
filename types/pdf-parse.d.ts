declare module "pdf-parse" {
  interface PDFInfo {
    numpages: number;
    info: Record<string, unknown>;
    version: string;
    text: string;
  }

  interface PDFOptions {
    maxPagesToParse?: number;
    pagerender?: (pageData: unknown) => string;
  }

  function pdf(buffer: Buffer, options?: PDFOptions): Promise<PDFInfo>;

  export default pdf;
}

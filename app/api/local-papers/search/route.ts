import { NextRequest, NextResponse } from "next/server";
import { searchLocalPapers } from "@/lib/localPapers";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;

  const keywords = searchParams.get("keywords") || "";
  const detailDescription = searchParams.get("detailDescription") || "";
  const startYear = searchParams.get("startYear") || undefined;
  const endYear = searchParams.get("endYear") || undefined;
  const maxResultsStr = searchParams.get("maxResults") || "20";
  const maxResults = Number.parseInt(maxResultsStr, 10) || 20;

  console.log("[local-papers-api] search params:", {
    keywords,
    detailDescription,
    startYear,
    endYear,
    maxResults,
  });

  try {
    const papers = await searchLocalPapers({
      keywords,
      detailDescription: detailDescription || undefined,
      startYear,
      endYear,
      maxResults,
    });

    console.log("[local-papers-api] found papers:", papers.length);

    if (papers.length === 0) {
      return NextResponse.json({
        papers: [],
        source: "local-papers",
        message: "No matching local papers found",
        shouldFallbackToMock: true,
      });
    }

    return NextResponse.json({
      papers,
      source: "local-papers",
    });
  } catch (error) {
    console.error("[local-papers-api] error:", error);
    return NextResponse.json({
      papers: [],
      source: "local-papers",
      message: "Failed to search local papers",
      shouldFallbackToMock: true,
    });
  }
}

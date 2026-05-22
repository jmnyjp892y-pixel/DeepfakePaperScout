export type PaperLabel = "strong" | "extended" | "not_recommended";

export type PaperComparisonItem = {
  id: string;
  title: string;
  methodType: string;
  spatialEvidence: string;
  frequencyEvidence: string;
  fusionEvidence: string;
  experimentEvidence: string;
  datasetEvidence: string;
  generalizationEvidence: string;
  limitation: string;
  recommendation: "strong" | "extended" | "not_recommended";
};

export type ReviewOutlineItem = {
  sectionTitle: string;
  sectionGoal: string;
  paperIds: string[];
  keyArgument: string;
  writingSuggestion: string;
};

export interface PaperSynthesis {
  overallSummary: string;
  researchDirections: {
    name: string;
    summary: string;
    paperIds: string[];
  }[];
  priorityReadingList: {
    id: string;
    title: string;
    priority: number;
    reason: string;
  }[];
  limitations: string;
  nextSteps: string;
  comparisonMatrix?: PaperComparisonItem[];
  reviewOutline?: ReviewOutlineItem[];
}

export interface Paper {
  id: string;
  title: string;
  authors: string;
  year: number;
  arxivLink: string;
  label: PaperLabel;
  abstract: string;
  abstractSnippet?: string; // 从 PDF 提取的摘要片段
  introSnippet?: string; // 从 PDF 提取的引言片段
  relevanceReason: string;
  reviewCategory: string;
  supportedClaim: string;
  citation: string;
  metadataStatus?: "enriched" | "pending"; // 元数据补全状态
  metadataSource?: string; // 元数据来源，如 "pdf_first_pages + openalex"
  abstractRelevanceAnalysis?: {
    userNeed: string;
    abstractSummary: string;
    matchPoints: string;
    limitations: string;
    finalLabelReason: string;
  };
  sectionSnippets?: {
    methodSnippet?: string;
    experimentSnippet?: string;
    datasetSnippet?: string;
    ablationSnippet?: string;
    generalizationSnippet?: string;
    spatialFrequencySnippet?: string;
  };
  sectionsStatus?: string; // 片段提取状态
  sectionRelevanceAnalysis?: {
    userNeed: string;
    evidenceLevel: "method" | "experiment" | "dataset" | "ablation" | "generalization" | "spatialFrequency" | "mixed" | "not_found";
    matchedSections: string[];
    evidenceSummary: string;
    matchPoints: string;
    limitations: string;
    finalDecision: string;
  };
}

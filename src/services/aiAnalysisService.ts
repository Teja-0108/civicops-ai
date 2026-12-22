import { CATEGORY_META } from '../data/demoReports';
import {
  AIAnalysisResult,
  CivicReport,
  DuplicateMatch,
  IssueCategory,
  SeverityLevel,
} from '../types/civic';

/**
 * Future integration contract for real AI services.
 * Replace the demo implementation inside `simulateAIAnalysis` with server-side
 * calls (e.g., vision classification, embedding-based duplicate search, and
 * structured complaint summarization) without changing UI components.
 */
export interface AIAnalysisInput {
  fileName: string;
  categoryHint?: IssueCategory;
  locationText?: string;
  descriptionText?: string;
  existingReports: CivicReport[];
}

export interface CivicAIProvider {
  analyzeSubmission(input: AIAnalysisInput): AIAnalysisResult;
  scoreNaturalLanguageQuery(query: string, report: CivicReport): number;
}

const KEYWORD_CATEGORY_MAP: Array<{ category: IssueCategory; keywords: string[] }> = [
  {
    category: IssueCategory.RoadDamage,
    keywords: ['pothole', 'road', 'asphalt', 'crack', 'sidewalk', 'curb', 'pavement', 'ramp', 'slab'],
  },
  {
    category: IssueCategory.WasteManagement,
    keywords: ['trash', 'waste', 'garbage', 'bin', 'recycling', 'litter', 'dump', 'cardboard', 'overflow'],
  },
  {
    category: IssueCategory.BrokenStreetlights,
    keywords: ['light', 'streetlight', 'lamp', 'dark', 'bulb', 'pole', 'flicker', 'lighting', 'unlit'],
  },
  {
    category: IssueCategory.DrainageProblems,
    keywords: ['drain', 'drainage', 'flood', 'water', 'puddle', 'grate', 'storm', 'leaves', 'clog', 'sewer'],
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

export function detectDuplicatesDemo(
  candidateCategory: IssueCategory,
  locationText: string,
  descriptionText: string,
  existingReports: CivicReport[]
): DuplicateMatch[] {
  const candidateTokens = new Set([
    ...tokenize(locationText),
    ...tokenize(descriptionText),
  ]);

  const matches: DuplicateMatch[] = [];

  for (const report of existingReports) {
    if (report.category !== candidateCategory) continue;

    const existingTokens = new Set([
      ...tokenize(report.location),
      ...tokenize(report.title),
      ...tokenize(report.description),
    ]);

    let overlap = 0;
    for (const token of candidateTokens) {
      if (existingTokens.has(token)) overlap += 1;
    }

    const baseScore = candidateTokens.size > 0 ? overlap / Math.max(candidateTokens.size, 3) : 0.45;
    const streetMatchBonus =
      locationText.trim().length > 0 &&
      tokenize(locationText).some((t) =>
        ['cedar', 'elm', 'maple', 'riverfront', 'market', 'oakwood'].includes(t) &&
        report.location.toLowerCase().includes(t)
      )
        ? 0.35
        : 0;

    const similarity = Math.min(0.95, Math.round((0.35 + baseScore * 0.4 + streetMatchBonus) * 100) / 100);

    if (similarity >= 0.7 || (locationText.trim().length === 0 && report.category === candidateCategory && matches.length === 0)) {
      if (similarity >= 0.68) {
        matches.push({
          reportId: report.id,
          similarityScore: similarity,
          reason:
            streetMatchBonus > 0
              ? `Matches same street corridor and category as ${report.id}.`
              : `Shares category and similar descriptive terms with ${report.id}.`,
        });
      }
    }
  }

  return matches.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 2);
}

function inferSeverityDemo(
  category: IssueCategory,
  combinedText: string
): { severity: SeverityLevel; rationale: string } {
  const lower = combinedText.toLowerCase();

  if (/(wheelchair|stroller|trip|urgent|danger|flood|exposed|live wire|crash|ramp)/.test(lower)) {
    return {
      severity: SeverityLevel.Urgent,
      rationale: 'Description mentions potential accessibility or immediate safety impact (simulated rule).',
    };
  }

  if (/(crosswalk|dark|cyclist|bike|bus|deep|wide|blocked|standing water)/.test(lower)) {
    return {
      severity: SeverityLevel.High,
      rationale: 'Affects active travel lanes or pedestrian visibility (simulated rule).',
    };
  }

  if (category === IssueCategory.RoadDamage || category === IssueCategory.BrokenStreetlights) {
    return {
      severity: SeverityLevel.High,
      rationale: `${CATEGORY_META[category].label} reports are prioritized for field safety review (simulated rule).`,
    };
  }

  if (category === IssueCategory.DrainageProblems) {
    return {
      severity: SeverityLevel.Medium,
      rationale: 'Moderate weather-dependent runoff risk (simulated rule).',
    };
  }

  return {
    severity: SeverityLevel.Medium,
    rationale: 'Standard neighborhood upkeep priority (simulated rule).',
  };
}

export const demoAIProvider: CivicAIProvider = {
  analyzeSubmission(input: AIAnalysisInput): AIAnalysisResult {
    const combinedText = `${input.fileName} ${input.locationText ?? ''} ${input.descriptionText ?? ''}`.toLowerCase();

    let bestCategory = input.categoryHint ?? IssueCategory.RoadDamage;
    let bestHits = 0;
    let detectedKeywords: string[] = [];

    for (const entry of KEYWORD_CATEGORY_MAP) {
      const hits = entry.keywords.filter((kw) => combinedText.includes(kw));
      if (hits.length > bestHits) {
        bestHits = hits.length;
        bestCategory = entry.category;
        detectedKeywords = hits;
      }
    }

    if (detectedKeywords.length === 0) {
      const fallbackEntry = KEYWORD_CATEGORY_MAP.find((e) => e.category === bestCategory);
      detectedKeywords = fallbackEntry ? fallbackEntry.keywords.slice(0, 3) : ['infrastructure'];
    }

    const confidenceScore =
      bestHits >= 2 ? 0.93 : bestHits === 1 ? 0.84 : input.categoryHint ? 0.89 : 0.64;

    const { severity, rationale } = inferSeverityDemo(bestCategory, combinedText);
    const duplicateMatches = detectDuplicatesDemo(
      bestCategory,
      input.locationText ?? '',
      input.descriptionText ?? '',
      input.existingReports
    );

    const catLabel = CATEGORY_META[bestCategory].label;
    const summaryMap: Record<IssueCategory, string> = {
      [IssueCategory.RoadDamage]:
        'Surface pavement wear or curb damage detected in preview; recommended for streets crew verification.',
      [IssueCategory.WasteManagement]:
        'Public waste receptacle overflow or stray litter identified; suitable for sanitation dispatch.',
      [IssueCategory.BrokenStreetlights]:
        'Potential unlit or malfunctioning streetlamp fixture; recommended for evening lighting check.',
      [IssueCategory.DrainageProblems]:
        'Possible blocked storm grate or pooling curb water; recommended for drainage inspection.',
    };

    return {
      isDemoData: true,
      suggestedCategory: bestCategory,
      confidenceScore,
      generatedSummary: summaryMap[bestCategory],
      suggestedSeverity: severity,
      severityRationale: rationale,
      duplicateMatches,
      detectedKeywords,
      modelNote: `Simulated ${catLabel.toLowerCase()} preview (DEMO DATA). No external AI model is connected.`,
    };
  },

  scoreNaturalLanguageQuery(query: string, report: CivicReport): number {
    const clean = query.trim().toLowerCase();
    if (!clean) return 1;

    const haystack = [
      report.id,
      report.title,
      report.description,
      report.location,
      report.district,
      CATEGORY_META[report.category].label,
      CATEGORY_META[report.category].shortLabel,
      report.status.replace('_', ' '),
      report.aiAnalysis.suggestedSeverity,
      report.aiAnalysis.generatedSummary,
      ...report.aiAnalysis.detectedKeywords,
    ]
      .join(' ')
      .toLowerCase();

    if (haystack.includes(clean)) return 10;

    const tokens = tokenize(clean).filter(
      (t) => !['the', 'and', 'for', 'near', 'with', 'show', 'find', 'all', 'reports', 'issues'].includes(t)
    );
    if (tokens.length === 0) return 1;

    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) {
        score += 2;
      }
    }
    return score;
  },
};

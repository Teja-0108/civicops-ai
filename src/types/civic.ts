export enum IssueCategory {
  RoadDamage = 'road_damage',
  WasteManagement = 'waste_management',
  BrokenStreetlights = 'broken_streetlights',
  DrainageProblems = 'drainage_problems',
}

export enum ReportStatus {
  Submitted = 'submitted',
  UnderReview = 'under_review',
  Assigned = 'assigned',
  Resolved = 'resolved',
}

export enum SeverityLevel {
  Low = 'low',
  Medium = 'medium',
  High = 'high',
  Urgent = 'urgent',
}

export interface CategoryMeta {
  id: IssueCategory;
  label: string;
  shortLabel: string;
  description: string;
  examples: string;
  accentHex: string;
  textClass: string;
  bgSoftClass: string;
  borderClass: string;
  barClass: string;
  defaultImage: string;
  defaultImageAlt: string;
}

export interface StatusHistoryEntry {
  id: string;
  status: ReportStatus;
  timestamp: string;
  actor: string;
  note: string;
  evidenceSummary?: string;
}

export interface DuplicateMatch {
  reportId: string;
  similarityScore: number; // 0 to 1
  reason: string;
}

export interface AIAnalysisResult {
  isDemoData: true;
  suggestedCategory: IssueCategory;
  confidenceScore: number; // 0 to 1
  generatedSummary: string;
  suggestedSeverity: SeverityLevel;
  severityRationale: string;
  duplicateMatches: DuplicateMatch[];
  detectedKeywords: string[];
  modelNote: string;
}

export interface MapCoordinates {
  x: number; // 0-100 normalized on demo neighborhood grid
  y: number; // 0-100 normalized on demo neighborhood grid
  district: string;
}

export interface CivicReport {
  id: string; // e.g., CIV-2026-1001
  title: string;
  category: IssueCategory;
  citizenCategoryOverride: boolean;
  description: string;
  location: string;
  district: string;
  coordinates: MapCoordinates;
  imageUrl: string;
  imageAlt: string;
  submittedAt: string; // ISO date string
  updatedAt: string;
  reporterName: string;
  status: ReportStatus;
  assignedTeam?: string;
  resolutionEvidence?: string;
  aiAnalysis: AIAnalysisResult;
  statusHistory: StatusHistoryEntry[];
  adminNotes: string[];
}

export interface SamplePhotoOption {
  id: string;
  label: string;
  categoryHint: IssueCategory;
  suggestedLocation: string;
  suggestedDistrict: string;
  imageUrl: string;
  imageAlt: string;
  descriptionHint: string;
}

export interface ReportFilterState {
  query: string;
  category: IssueCategory | 'all';
  status: ReportStatus | 'all';
  sortBy: 'newest' | 'oldest' | 'severity';
}

export type RouteView =
  | { page: 'landing' }
  | { page: 'report' }
  | { page: 'reports' }
  | { page: 'report-detail'; reportId: string }
  | { page: 'track'; initialId?: string }
  | { page: 'admin' };

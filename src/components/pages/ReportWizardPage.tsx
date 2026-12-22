import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  MapPin,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  CATEGORY_LIST,
  CATEGORY_META,
  DISTRICTS,
  SAMPLE_PHOTO_OPTIONS,
} from '../../data/demoReports';
import { NewReportPayload, StoreActionResult } from '../../hooks/useReportsStore';
import { demoAIProvider } from '../../services/aiAnalysisService';
import {
  AIAnalysisResult,
  CivicReport,
  IssueCategory,
  RouteView,
  SamplePhotoOption,
} from '../../types/civic';
import { prepareReportImage } from '../../utils/imageUpload';
import { validateWizardDetails, WizardValidationErrors } from '../../utils/reportLogic';
import { CivicImage } from '../ui/CivicImage';
import { DemoBadge } from '../ui/DemoBadge';
import { CategoryIcon } from '../ui/Icons';
import { SeverityText } from '../ui/StatusText';

interface ReportWizardPageProps {
  existingReports: CivicReport[];
  onSubmitReport: (payload: NewReportPayload) => Promise<StoreActionResult>;
  onNavigate: (route: RouteView) => void;
}

const STEP_LABELS = [
  { num: 1, label: 'Photo' },
  { num: 2, label: 'AI preview' },
  { num: 3, label: 'Category' },
  { num: 4, label: 'Details' },
  { num: 5, label: 'Review' },
];

export function ReportWizardPage({
  existingReports,
  onSubmitReport,
  onNavigate,
}: ReportWizardPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTimersRef = useRef<number[]>([]);
  const submitTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const uploadRequestIdRef = useRef<number>(0);

  const [step, setStep] = useState<number>(1);
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageAlt, setImageAlt] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [categoryHint, setCategoryHint] = useState<IssueCategory | undefined>(undefined);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<IssueCategory>(IssueCategory.RoadDamage);
  const [hasUserOverriddenCategory, setHasUserOverriddenCategory] = useState<boolean>(false);
  const [location, setLocation] = useState<string>('');
  const [district, setDistrict] = useState<string>(DISTRICTS[0]);
  const [description, setDescription] = useState<string>('');
  const [reporterName, setReporterName] = useState<string>('');
  const [validationErrors, setValidationErrors] = useState<WizardValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [createdReport, setCreatedReport] = useState<CivicReport | null>(null);

  const clearUploadTimers = () => {
    for (const timer of uploadTimersRef.current) {
      window.clearTimeout(timer);
    }
    uploadTimersRef.current = [];
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearUploadTimers();
      if (submitTimerRef.current !== null) {
        window.clearTimeout(submitTimerRef.current);
        submitTimerRef.current = null;
      }
    };
  }, []);

  const aiPreview: AIAnalysisResult = useMemo(() => {
    return demoAIProvider.analyzeSubmission({
      fileName: fileName || 'uploaded_issue.jpg',
      categoryHint,
      locationText: location,
      descriptionText: description,
      existingReports,
    });
  }, [fileName, categoryHint, location, description, existingReports]);

  const animateSimulatedUpload = (requestId: number, onComplete: () => void) => {
    clearUploadTimers();
    setIsUploading(true);
    setUploadProgress(20);
    uploadTimersRef.current.push(
      window.setTimeout(() => {
        if (isMountedRef.current && uploadRequestIdRef.current === requestId) {
          setUploadProgress(65);
        }
      }, 110),
      window.setTimeout(() => {
        if (isMountedRef.current && uploadRequestIdRef.current === requestId) {
          setUploadProgress(100);
        }
      }, 220),
      window.setTimeout(() => {
        if (!isMountedRef.current || uploadRequestIdRef.current !== requestId) return;
        setIsUploading(false);
        onComplete();
      }, 320)
    );
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so re-selecting the same file triggers onChange again.
    event.target.value = '';
    setUploadError(null);
    if (!file) return;

    const requestId = uploadRequestIdRef.current + 1;
    uploadRequestIdRef.current = requestId;
    clearUploadTimers();
    setIsUploading(true);
    setUploadProgress(15);

    const prepared = await prepareReportImage(file);
    if (!isMountedRef.current || uploadRequestIdRef.current !== requestId) {
      return;
    }

    if (!prepared.ok) {
      setIsUploading(false);
      setUploadProgress(0);
      setUploadError(prepared.error);
      return;
    }

    animateSimulatedUpload(requestId, () => {
      setImageUrl(prepared.dataUrl);
      setImageAlt(`Citizen uploaded photo: ${file.name}`);
      setFileName(file.name);
      setCategoryHint(undefined);
      setHasUserOverriddenCategory(false);
      setSubmitError(null);
      const analysis = demoAIProvider.analyzeSubmission({
        fileName: file.name,
        existingReports,
      });
      setSelectedCategory(analysis.suggestedCategory);
    });
  };

  const handleChooseSample = (sample: SamplePhotoOption) => {
    const requestId = uploadRequestIdRef.current + 1;
    uploadRequestIdRef.current = requestId;
    setUploadError(null);
    setSubmitError(null);
    animateSimulatedUpload(requestId, () => {
      setImageUrl(sample.imageUrl);
      setImageAlt(sample.imageAlt);
      setFileName(`${sample.id}.jpg`);
      setCategoryHint(sample.categoryHint);
      setSelectedCategory(sample.categoryHint);
      setHasUserOverriddenCategory(false);
      if (!location) setLocation(sample.suggestedLocation);
      setDistrict(sample.suggestedDistrict);
      if (!description) setDescription(sample.descriptionHint);
    });
  };

  const goNext = () => {
    if (step === 1) {
      if (!imageUrl) {
        setUploadError('Please upload a photograph or choose one of the demo examples before continuing.');
        return;
      }
      setUploadError(null);
      if (!hasUserOverriddenCategory) {
        setSelectedCategory(aiPreview.suggestedCategory);
      }
      setStep(2);
      return;
    }

    if (step === 4) {
      const errors = validateWizardDetails({ location, description, reporterName });
      setValidationErrors(errors);
      if (Object.keys(errors).length > 0) return;
    }

    setSubmitError(null);
    setStep((prev) => Math.min(5, prev + 1));
  };

  const goBack = () => {
    setSubmitError(null);
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleSubmit = () => {
    if (isSubmitting) return;
    const errors = validateWizardDetails({ location, description, reporterName });
    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      setStep(4);
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);
    if (submitTimerRef.current !== null) {
      window.clearTimeout(submitTimerRef.current);
    }
    submitTimerRef.current = window.setTimeout(async () => {
      submitTimerRef.current = null;
      if (!isMountedRef.current) return;
      const citizenCategoryOverride = selectedCategory !== aiPreview.suggestedCategory;
      const saved = await onSubmitReport({
        category: selectedCategory,
        citizenCategoryOverride,
        description,
        location,
        district,
        imageUrl,
        imageAlt,
        reporterName,
        aiAnalysis: aiPreview,
      });
      if (!isMountedRef.current) return;
      setIsSubmitting(false);
      if (!saved.ok) {
        setSubmitError(saved.error);
        return;
      }
      setCreatedReport(saved.report);
    }, 260);
  };

  const resetWizard = () => {
    clearUploadTimers();
    if (submitTimerRef.current !== null) {
      window.clearTimeout(submitTimerRef.current);
      submitTimerRef.current = null;
    }
    uploadRequestIdRef.current += 1;
    setStep(1);
    setImageUrl('');
    setImageAlt('');
    setFileName('');
    setCategoryHint(undefined);
    setHasUserOverriddenCategory(false);
    setUploadProgress(0);
    setIsUploading(false);
    setUploadError(null);
    setLocation('');
    setDistrict(DISTRICTS[0]);
    setDescription('');
    setReporterName('');
    setValidationErrors({});
    setSubmitError(null);
    setIsSubmitting(false);
    setCreatedReport(null);
  };

  if (createdReport) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-line rounded-2xl shadow-sm p-6 sm:p-10 text-center space-y-6">
          <div className="w-14 h-14 rounded-2xl bg-civic-green-soft text-civic-green mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Report submitted to demo queue
            </h1>
            <p className="text-ink-muted max-w-lg mx-auto">
              Your demonstration report has been saved locally in this browser. No information was
              transmitted to any real municipal authority.
            </p>
          </div>

          <div className="bg-surface-muted rounded-xl p-5 max-w-sm mx-auto space-y-1">
            <p className="text-xs font-medium text-ink-subtle">Your demonstration tracking ID</p>
            <p className="font-mono text-2xl font-bold text-ink tracking-tight" data-testid="new-tracking-id">
              {createdReport.id}
            </p>
            <p className="text-xs text-ink-muted pt-1">
              {CATEGORY_META[createdReport.category].label} · {createdReport.district}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'track', initialId: createdReport.id })}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-xl transition-colors cursor-pointer"
            >
              Track this report
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'report-detail', reportId: createdReport.id })}
              className="px-5 py-2.5 text-sm font-semibold text-ink bg-surface-muted hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              View report details
            </button>
            <button
              type="button"
              onClick={resetWizard}
              className="px-5 py-2.5 text-sm font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              Submit another
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="space-y-2 mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
          Report a neighborhood issue
        </h1>
        <p className="text-ink-muted">
          Follow the five quick steps below. All AI previews in this prototype are simulated and
          marked as DEMO DATA.
        </p>
      </div>

      {/* Stepper */}
      <nav aria-label="Reporting steps" className="mb-8">
        <ol className="grid grid-cols-5 gap-2">
          {STEP_LABELS.map((item) => {
            const isComplete = step > item.num;
            const isCurrent = step === item.num;
            return (
              <li key={item.num} className="flex flex-col gap-1.5">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    isComplete
                      ? 'bg-civic-green'
                      : isCurrent
                        ? 'bg-civic-blue'
                        : 'bg-slate-200'
                  }`}
                />
                <div className="flex items-center gap-1.5">
                  <span
                    className={`font-mono text-xs font-semibold ${
                      isCurrent ? 'text-civic-blue' : isComplete ? 'text-civic-green' : 'text-ink-subtle'
                    }`}
                  >
                    {isComplete ? <Check className="w-3.5 h-3.5 inline" aria-hidden="true" /> : `0${item.num}`}
                  </span>
                  <span
                    className={`text-xs font-medium truncate ${
                      isCurrent ? 'text-ink' : 'text-ink-subtle'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Main Step Card */}
      <div className="bg-white border border-line rounded-2xl shadow-sm p-6 sm:p-8 space-y-6">
        {/* Step 1: Upload / Photograph */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-ink">1. Upload or photograph the issue</h2>
              <p className="text-sm text-ink-muted">
                Take a clear photo or pick a sample street photograph below to try the workflow.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-6 items-start">
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  id="issue-photo-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[210px] border-2 border-dashed border-slate-300 hover:border-civic-blue hover:bg-civic-blue-soft/40 rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-3 transition-colors cursor-pointer"
                >
                  <span className="w-12 h-12 rounded-xl bg-civic-blue-soft text-civic-blue flex items-center justify-center">
                    <Upload className="w-6 h-6" aria-hidden="true" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink">
                      Click to upload or take a photo
                    </p>
                    <p className="text-xs text-ink-subtle">JPG, PNG, or WebP up to 5 MB</p>
                  </div>
                </button>

                {isUploading && (
                  <div className="space-y-1.5" role="status" aria-live="polite">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Preparing image preview…</span>
                      <span className="tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-civic-blue transition-all duration-150"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {uploadError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{uploadError}</span>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {imageUrl ? (
                  <div className="space-y-2">
                    <div className="aspect-[4/3] rounded-xl overflow-hidden border border-line bg-slate-100">
                      <CivicImage src={imageUrl} alt={imageAlt} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                      <span className="truncate font-mono">{fileName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          uploadRequestIdRef.current += 1;
                          clearUploadTimers();
                          setIsUploading(false);
                          setUploadProgress(0);
                          setUploadError(null);
                          setImageUrl('');
                          setImageAlt('');
                          setFileName('');
                          setCategoryHint(undefined);
                          setHasUserOverriddenCategory(false);
                        }}
                        className="text-red-600 hover:text-red-700 font-semibold whitespace-nowrap cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="aspect-[4/3] rounded-xl border border-line bg-surface-muted flex flex-col items-center justify-center gap-2 text-ink-subtle p-4 text-center">
                    <Camera className="w-7 h-7" aria-hidden="true" />
                    <p className="text-sm font-medium text-ink-muted">No photo selected yet</p>
                    <p className="text-xs">Upload a file or choose a demo example below.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              <p className="text-sm font-semibold text-ink">Or try a demonstration photo</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {SAMPLE_PHOTO_OPTIONS.map((sample) => {
                  const selected = imageUrl === sample.imageUrl;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleChooseSample(sample)}
                      className={`text-left rounded-xl overflow-hidden border transition-all cursor-pointer ${
                        selected
                          ? 'border-civic-blue ring-2 ring-blue-100'
                          : 'border-line hover:border-slate-300'
                      }`}
                    >
                      <div className="aspect-[4/3] bg-slate-100">
                        <CivicImage
                          src={sample.imageUrl}
                          alt={sample.imageAlt}
                          categoryFallback={sample.categoryHint}
                        />
                      </div>
                      <p className="p-2 text-xs font-medium text-ink truncate">{sample.label}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Simulated AI Analysis Preview */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-ink">2. AI analysis preview</h2>
                <p className="text-sm text-ink-muted">
                  Simulated preview showing how automated triage will assist citizens in the future.
                </p>
              </div>
              <DemoBadge label="DEMO DATA" />
            </div>

            <div className="grid md:grid-cols-12 gap-6 items-start">
              <div className="md:col-span-5">
                <div className="aspect-[4/3] rounded-xl overflow-hidden border border-line bg-slate-100">
                  <CivicImage src={imageUrl} alt={imageAlt} />
                </div>
                <p className="text-xs text-ink-subtle font-mono mt-2 truncate">{fileName}</p>
              </div>

              <div className="md:col-span-7 space-y-5">
                <div className="bg-surface-muted rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-ink-subtle inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-civic-purple" aria-hidden="true" />
                        <span>Suggested category (simulated)</span>
                      </p>
                      <p className="text-lg font-bold text-ink">
                        {CATEGORY_META[aiPreview.suggestedCategory].label}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-medium text-ink-subtle">Confidence</p>
                      <p className="font-mono text-lg font-bold text-civic-purple tabular-nums">
                        {Math.round(aiPreview.confidenceScore * 100)}%
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-1">
                    <p className="text-xs font-medium text-ink-subtle">Simulated complaint summary</p>
                    <p className="text-sm text-ink leading-relaxed">{aiPreview.generatedSummary}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-ink-subtle">Suggested severity</p>
                      <div className="pt-0.5">
                        <SeverityText severity={aiPreview.suggestedSeverity} />
                      </div>
                    </div>
                    <p className="text-xs text-ink-muted max-w-xs">{aiPreview.severityRationale}</p>
                  </div>
                </div>

                {aiPreview.duplicateMatches.length > 0 && (
                  <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-1.5">
                    <p className="text-sm font-semibold text-orange-800">
                      Possible similar report found ({aiPreview.duplicateMatches.length})
                    </p>
                    <p className="text-xs text-orange-700 leading-relaxed">
                      Demo duplicate check flagged{' '}
                      <span className="font-mono font-semibold">
                        {aiPreview.duplicateMatches[0].reportId}
                      </span>{' '}
                      ({Math.round(aiPreview.duplicateMatches[0].similarityScore * 100)}% simulated
                      similarity). You can still continue and submit your report.
                    </p>
                  </div>
                )}

                <p className="text-xs text-ink-subtle">{aiPreview.modelNote}</p>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Confirm or Correct Category */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-ink">3. Confirm or correct the category</h2>
              <p className="text-sm text-ink-muted">
                You always have the final say. Pick the category that best describes the issue.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4" role="radiogroup" aria-label="Issue category">
              {CATEGORY_LIST.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                const isAISuggested = aiPreview.suggestedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setSelectedCategory(cat.id);
                      setHasUserOverriddenCategory(true);
                    }}
                    className={`text-left p-5 rounded-xl border transition-all flex items-start gap-4 cursor-pointer ${
                      isSelected
                        ? `${cat.borderClass} ${cat.bgSoftClass} ring-2 ring-offset-1 ring-blue-100`
                        : 'border-line bg-white hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center ${
                        isSelected ? 'bg-white shadow-xs' : cat.bgSoftClass
                      } ${cat.textClass}`}
                    >
                      <CategoryIcon category={cat.id} className="w-5 h-5" />
                    </span>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-ink">{cat.label}</span>
                        {isAISuggested && (
                          <span className="text-[11px] font-medium text-civic-purple">
                            · Suggested (demo)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted leading-relaxed">{cat.description}</p>
                      <p className="text-[11px] text-ink-subtle pt-0.5">{cat.examples}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 4: Location and Description */}
        {step === 4 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-ink">4. Where is it, and what happened?</h2>
              <p className="text-sm text-ink-muted">
                Specific street names or nearby landmarks help reviewers spot duplicates and route
                crews faster.
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="report-location" className="block text-sm font-semibold text-ink">
                  Street address or landmark
                </label>
                <div className="relative">
                  <MapPin
                    className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="report-location"
                    type="text"
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      if (validationErrors.location) {
                        setValidationErrors((prev) => ({ ...prev, location: undefined }));
                      }
                    }}
                    placeholder="e.g., 412 Cedar Avenue near Oakwood Crossing"
                    className={`w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl border bg-white text-ink placeholder:text-slate-400 ${
                      validationErrors.location ? 'border-red-400' : 'border-line'
                    }`}
                  />
                </div>
                {validationErrors.location && (
                  <p role="alert" className="text-xs text-red-600 font-medium">
                    {validationErrors.location}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-district" className="block text-sm font-semibold text-ink">
                  Neighborhood
                </label>
                <select
                  id="report-district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line bg-white text-ink"
                >
                  {DISTRICTS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-description" className="block text-sm font-semibold text-ink">
                Description
              </label>
              <textarea
                id="report-description"
                rows={4}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (validationErrors.description) {
                    setValidationErrors((prev) => ({ ...prev, description: undefined }));
                  }
                }}
                placeholder="Describe the size, hazard, or how long you have noticed this issue."
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white text-ink placeholder:text-slate-400 resize-y ${
                  validationErrors.description ? 'border-red-400' : 'border-line'
                }`}
              />
              {validationErrors.description ? (
                <p role="alert" className="text-xs text-red-600 font-medium">
                  {validationErrors.description}
                </p>
              ) : (
                <p className="text-xs text-ink-subtle tabular-nums">
                  {description.trim().length} characters (minimum 15)
                </p>
              )}
            </div>

            <div className="space-y-1.5 max-w-sm">
              <label htmlFor="reporter-name" className="block text-sm font-semibold text-ink">
                Your name <span className="font-normal text-ink-subtle">(optional)</span>
              </label>
              <input
                id="reporter-name"
                type="text"
                value={reporterName}
                onChange={(e) => {
                  setReporterName(e.target.value);
                  if (validationErrors.reporterName) {
                    setValidationErrors((prev) => ({ ...prev, reporterName: undefined }));
                  }
                }}
                placeholder="Neighborhood Resident"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line bg-white text-ink placeholder:text-slate-400"
              />
              {validationErrors.reporterName && (
                <p role="alert" className="text-xs text-red-600 font-medium">
                  {validationErrors.reporterName}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Step 5: Review and Submit */}
        {step === 5 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-ink">5. Review and submit</h2>
              <p className="text-sm text-ink-muted">
                Double-check your details. Submitting saves this report in local demo storage only.
              </p>
            </div>

            <div className="grid md:grid-cols-12 gap-6 items-start">
              <div className="md:col-span-5 aspect-[4/3] rounded-xl overflow-hidden border border-line bg-slate-100">
                <CivicImage src={imageUrl} alt={imageAlt} />
              </div>
              <div className="md:col-span-7 space-y-4">
                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="py-2.5 flex items-start justify-between gap-4">
                    <dt className="text-ink-subtle">Category</dt>
                    <dd className="font-semibold text-ink text-right">
                      {CATEGORY_META[selectedCategory].label}
                      {selectedCategory !== aiPreview.suggestedCategory && (
                        <span className="block text-xs font-normal text-ink-subtle">
                          Updated from suggested {CATEGORY_META[aiPreview.suggestedCategory].label}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-start justify-between gap-4">
                    <dt className="text-ink-subtle">Location</dt>
                    <dd className="font-medium text-ink text-right">
                      {location} · {district}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-start justify-between gap-4">
                    <dt className="text-ink-subtle">Reported by</dt>
                    <dd className="font-medium text-ink text-right">
                      {reporterName.trim() || 'Neighborhood Resident'}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-start justify-between gap-4">
                    <dt className="text-ink-subtle flex items-center gap-1.5">
                      <span>Suggested severity</span>
                      <DemoBadge />
                    </dt>
                    <dd>
                      <SeverityText severity={aiPreview.suggestedSeverity} />
                    </dd>
                  </div>
                  <div className="py-3 space-y-1">
                    <dt className="text-ink-subtle">Description</dt>
                    <dd className="text-ink leading-relaxed">{description}</dd>
                  </div>
                </dl>

                {aiPreview.duplicateMatches.length > 0 && (
                  <p className="text-xs text-orange-700 bg-orange-50 border border-orange-200 rounded-xl p-3">
                    Note: Demo duplicate check flagged possible overlap with{' '}
                    <span className="font-mono font-semibold">
                      {aiPreview.duplicateMatches[0].reportId}
                    </span>
                    . A reviewer will compare both reports.
                  </p>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="pt-6 border-t border-slate-100 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={goBack}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-ink-muted hover:text-ink bg-surface-muted hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate({ page: 'landing' })}
              className="px-4 py-2.5 text-sm font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              Cancel
            </button>
          )}

          {step < 5 ? (
            <button
              type="button"
              onClick={goNext}
              disabled={isUploading}
              className="inline-flex items-center gap-1.5 px-6 py-2.5 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <span>{step === 2 ? 'Confirm category' : 'Continue'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-civic-green hover:bg-green-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>{isSubmitting ? 'Submitting…' : 'Submit demo report'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

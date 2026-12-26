export type UserRole = "STUDENT" | "ADMIN";

export type OpportunityType = "INTERNSHIP" | "FRESHER_JOB";

export type WorkMode = "ONSITE" | "HYBRID" | "REMOTE";

export type JobStatus =
  | "ACTIVE"
  | "POSSIBLY_CLOSED"
  | "EXPIRED"
  | "ARCHIVED"
  | "DRAFT";

export type SourceType = "COMPANY_CAREERS" | "JOB_BOARD" | "ATS_FEED" | "MANUAL";

export type SourceHealthStatus = "UNKNOWN" | "HEALTHY" | "DEGRADED" | "FAILING";

export type FetchRunStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";

export type ApplicationStatus =
  | "INTERESTED"
  | "SAVED"
  | "APPLIED"
  | "ONLINE_ASSESSMENT"
  | "INTERVIEW"
  | "SELECTED"
  | "REJECTED"
  | "WITHDRAWN";

export type NotificationType =
  | "JOB_MATCH"
  | "DEADLINE_REMINDER"
  | "APPLICATION_UPDATE"
  | "SYSTEM";

export type JobHistoryAction =
  | "CREATED"
  | "UPDATED"
  | "MARKED_POSSIBLY_CLOSED"
  | "EXPIRED"
  | "REOPENED"
  | "ARCHIVED"
  | "FLAGGED_FOR_REVIEW"
  | "REVIEW_RESOLVED";

export type ResumeParseStatus =
  | "PENDING"
  | "COMPLETED"
  | "NEEDS_REVIEW"
  | "SCANNED_PDF"
  | "FAILED";

export interface ResumeEducationEntry {
  institution: string | null;
  degree: string | null;
  branch: string | null;
  graduationYear: number | null;
  cgpa: number | null;
}

export interface ResumeExperienceEntry {
  role: string;
  organization: string | null;
  duration: string | null;
  highlights: string[];
}

export interface ResumeProjectEntry {
  title: string;
  technologies: string[];
  description: string | null;
}

export interface StructuredResumeData {
  name: string | null;
  education: ResumeEducationEntry[];
  graduationYear: number | null;
  skills: string[];
  experience: ResumeExperienceEntry[];
  projects: ResumeProjectEntry[];
  technologies: string[];
  warnings: string[];
}

export interface ResumeSummary {
  id: string;
  userId: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  parseStatus: ResumeParseStatus;
  parseError: string | null;
  extractedText: string | null;
  parsedSkills: string[];
  parsedData: StructuredResumeData | null;
  reviewedData: StructuredResumeData | null;
  isReviewed: boolean;
  isPrimary: boolean;
  parsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateResumeReviewRequest {
  title?: string;
  isPrimary?: boolean;
  reviewedData?: StructuredResumeData;
  syncToProfile?: boolean;
}

export interface CompanySummary {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoUrl: string | null;
  industry: string | null;
  headquarters: string | null;
  isVerified: boolean;
}

export interface JobSkillSummary {
  id: string;
  name: string;
  normalizedName: string;
  isRequired: boolean;
}

export type JobVerificationStatus =
  | "LIVE_VERIFIED"
  | "INDEXED"
  | "UNVERIFIED"
  | "CLOSED";

export interface JobSummary {
  id: string;
  title: string;
  slug: string;
  opportunityType: OpportunityType;
  workMode: WorkMode;
  status: JobStatus;
  location: string;
  isIndiaRemote: boolean;
  stipendMin: number | null;
  stipendMax: number | null;
  ctcMinLpa: number | null;
  ctcMaxLpa: number | null;
  currency: string;
  durationMonths: number | null;
  minCgpa: number | null;
  maxActiveBacklogs: number | null;
  eligibleBranches: string[];
  eligibleDegrees: string[];
  eligibleGradYears: number[];
  description: string;
  eligibilityNotes: string | null;
  applyUrl: string;
  applicationUrl?: string | null;
  originalApplicationUrl?: string | null;
  sourceUrl?: string | null;
  sourcePlatform?: string | null;
  sourceType?: SourceType | null;
  sourceName?: string | null;
  externalJobId?: string | null;
  lastVerifiedAt?: string | null;
  verificationStatus?: JobVerificationStatus;
  experienceText?: string | null;
  deadlineAt: string | null;
  postedAt: string | null;
  createdAt?: string;
  isSaved?: boolean;
  company: CompanySummary;
  skills: JobSkillSummary[];
  match?: JobMatchSummary | null;
}

export type EligibilityStatus =
  | "ELIGIBLE"
  | "POSSIBLY_ELIGIBLE"
  | "INELIGIBLE"
  | "UNKNOWN";

export type HardCheckStatus = "MET" | "FAILED" | "UNKNOWN";

export type HardEligibilityCriterion =
  | "GRADUATION_YEAR"
  | "DEGREE"
  | "BRANCH"
  | "MIN_CGPA"
  | "ACTIVE_BACKLOGS"
  | "EXPERIENCE"
  | "RESTRICTIONS";

export interface HardEligibilityCheck {
  criterion: HardEligibilityCriterion;
  label: string;
  status: HardCheckStatus;
  statedOnJob: boolean;
  requiredValue: string;
  studentValue: string;
  detail: string;
}

export interface ScoreComponentBreakdown {
  key:
    | "skills"
    | "educationEligibility"
    | "roleRelevance"
    | "locationWorkMode";
  label: string;
  weightPercent: number;
  weightedScore: number;
  rawScorePercent: number;
  summary: string;
}

export interface MatchExplanation {
  eligibilitySummary: string;
  hardChecks: HardEligibilityCheck[];
  components: ScoreComponentBreakdown[];
  matchedPreferredSkills: string[];
  relatedSkills: Array<{ requiredSkill: string; matchedVia: string }>;
  semanticSimilarity: number;
  highlights: string[];
  gaps: string[];
  studentSourcesUsed: {
    hasProfile: boolean;
    primaryResumeId: string | null;
    primaryResumeTitle: string | null;
  };
}

export interface JobMatchSummary {
  jobId: string;
  userId: string;
  resumeId: string | null;
  eligibilityStatus: EligibilityStatus;
  overallScore: number;
  skillScore: number;
  educationScore: number;
  roleScore: number;
  locationScore: number;
  matchedSkills: string[];
  missingRequiredSkills: string[];
  preferredSkills: string[];
  explanation: MatchExplanation;
  isCached: boolean;
  computedAt: string;
}

export interface RecommendedMatchesSummary {
  totalActiveJobs: number;
  eligibleCount: number;
  possiblyEligibleCount: number;
  ineligibleCount: number;
  unknownCount: number;
  cacheHits: number;
  recalculated: number;
  primaryResumeId: string | null;
  primaryResumeTitle: string | null;
}

export interface RecommendedMatchesResponse {
  jobs: JobSummary[];
  summary: RecommendedMatchesSummary;
}

export interface RecalculateMatchesResponse {
  recalculatedCount: number;
  eligibleCount: number;
  possiblyEligibleCount: number;
  ineligibleCount: number;
  unknownCount: number;
  computedAt: string;
}

export type JobSortOption = "recent" | "relevance";

export interface JobListQuery {
  page?: number;
  limit?: number;
  search?: string;
  opportunityType?: OpportunityType;
  workMode?: WorkMode;
  status?: JobStatus;
  sourceSlug?: string;
  location?: string;
  gradYear?: number;
  degree?: string;
  branch?: string;
  skills?: string;
  minStipendInr?: number;
  minCtcLpa?: number;
  hasCompensation?: boolean;
  postedWithinDays?: number;
  savedOnly?: boolean;
  sort?: JobSortOption;
}

export interface SavedJobSummary {
  id: string;
  jobId: string;
  notes: string | null;
  createdAt: string;
  job: JobSummary;
}

export interface JobSourceSummary {
  id: string;
  name: string;
  slug: string;
  sourceType: SourceType;
  adapterType: string;
  baseUrl: string;
  isActive: boolean;
  healthStatus: SourceHealthStatus;
  consecutiveFailures: number;
  lastFetchedAt: string | null;
  lastSuccessAt: string | null;
  lastErrorMessage: string | null;
  rateLimitMs: number;
  respectRobotsTxt: boolean;
}

export interface FetchRunSummary {
  id: string;
  sourceId: string;
  sourceSlug?: string;
  sourceName?: string;
  status: FetchRunStatus;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  itemsFound: number;
  itemsCreated: number;
  itemsUpdated: number;
  itemsMarkedClosed: number;
  itemsSkipped: number;
  errorMessage: string | null;
}

export interface IngestionBatchResult {
  fetchRun: FetchRunSummary;
  source: JobSourceSummary;
}

export interface StudentProfileSummary {
  id: string;
  userId: string;
  collegeName: string | null;
  degree: string | null;
  branch: string | null;
  graduationYear: number | null;
  cgpa: number | null;
  activeBacklogs: number;
  city: string | null;
  state: string | null;
  phone: string | null;
  skills: string[];
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserPreferenceSummary {
  id: string;
  userId: string;
  preferredRoles: string[];
  preferredTypes: OpportunityType[];
  preferredWorkModes: WorkMode[];
  preferredLocations: string[];
  minStipendInr: number | null;
  minCtcLpa: number | null;
  emailAlertsEnabled: boolean;
  realtimeAlertsEnabled: boolean;
  digestFrequency: string;
  minMatchScore: number;
  alertGradYears: number[];
  includePossiblyEligibleAlerts: boolean;
  telegramAlertsEnabled: boolean;
  telegramChatId: string | null;
  telegramOptedInAt: string | null;
  maxAlertsPerDay: number;
  createdAt: string;
  updatedAt: string;
}

export type NotificationChannel = "IN_APP" | "EMAIL" | "TELEGRAM";

export type DeliveryStatus =
  | "PENDING"
  | "SENT"
  | "FAILED"
  | "SKIPPED"
  | "RATE_LIMITED";

export interface NotificationDeliverySummary {
  id: string;
  channel: NotificationChannel;
  status: DeliveryStatus;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
}

export interface NotificationSummary {
  id: string;
  userId: string;
  jobId: string | null;
  savedSearchId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  matchScore: number | null;
  eligibilityStatus: EligibilityStatus | null;
  isRead: boolean;
  readAt: string | null;
  metadata: {
    jobSlug?: string;
    companyName?: string;
    applyUrl?: string;
    matchedSkills?: string[];
    missingRequiredSkills?: string[];
    matchedSavedSearchName?: string;
    reason?: string;
  } | null;
  deliveries: NotificationDeliverySummary[];
  createdAt: string;
}

export interface NotificationListResponse {
  notifications: NotificationSummary[];
  unreadCount: number;
}

export interface SavedSearchFilters {
  search?: string;
  opportunityType?: OpportunityType;
  workMode?: WorkMode;
  gradYear?: number;
  degree?: string;
  branch?: string;
  location?: string;
  skills?: string;
  minStipendInr?: number;
  minCtcLpa?: number;
  hasCompensation?: boolean;
}

export interface SavedSearchSummary {
  id: string;
  userId: string;
  name: string;
  queryFilters: SavedSearchFilters;
  alertsEnabled: boolean;
  minMatchScore: number | null;
  gradYears: number[];
  lastTriggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSavedSearchRequest {
  name: string;
  queryFilters: SavedSearchFilters;
  alertsEnabled?: boolean;
  minMatchScore?: number | null;
  gradYears?: number[];
}

export interface UpdateSavedSearchRequest {
  name?: string;
  queryFilters?: SavedSearchFilters;
  alertsEnabled?: boolean;
  minMatchScore?: number | null;
  gradYears?: number[];
}

export interface UpdateAlertPreferencesRequest {
  emailAlertsEnabled?: boolean;
  realtimeAlertsEnabled?: boolean;
  digestFrequency?: "INSTANT" | "DAILY" | "WEEKLY";
  minMatchScore?: number;
  alertGradYears?: number[];
  includePossiblyEligibleAlerts?: boolean;
  telegramAlertsEnabled?: boolean;
  telegramChatId?: string | null;
  maxAlertsPerDay?: number;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isEmailVerified: boolean;
  onboardingCompleted: boolean;
  onboardingStep: number;
  onboardingCompletedAt: string | null;
  privacyPolicyVersion?: string | null;
  privacyConsentAt?: string | null;
  termsAcceptedAt?: string | null;
  aiProcessingConsent?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PrivacyConsentSummary {
  privacyPolicyVersion: string | null;
  privacyConsentAt: string | null;
  termsAcceptedAt: string | null;
  aiProcessingConsent: boolean;
  emailAlertsEnabled: boolean;
  realtimeAlertsEnabled: boolean;
  telegramAlertsEnabled: boolean;
}

export interface UpdatePrivacyConsentRequest {
  acceptLatestPolicy?: boolean;
  aiProcessingConsent?: boolean;
  emailAlertsEnabled?: boolean;
  realtimeAlertsEnabled?: boolean;
  telegramAlertsEnabled?: boolean;
}

export interface DeleteAccountRequest {
  confirmationText: "DELETE";
  password?: string;
}

export interface AccountDataExport {
  exportedAt: string;
  user: AuthUser;
  profile: StudentProfileSummary | null;
  preference: UserPreferenceSummary | null;
  resumes: Array<{
    id: string;
    title: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    parseStatus: ResumeParseStatus;
    parsedSkills: string[];
    reviewedData: StructuredResumeData | null;
    isPrimary: boolean;
    createdAt: string;
  }>;
  savedJobsCount: number;
  savedJobs: Array<{
    jobId: string;
    jobTitle: string;
    companyName: string;
    notes: string | null;
    createdAt: string;
  }>;
  savedSearches: SavedSearchSummary[];
  applications: Array<{
    id: string;
    jobTitle: string;
    companyName: string;
    status: ApplicationStatus;
    externalApplyUrl: string;
    appliedAt: string | null;
    createdAt: string;
  }>;
  notificationsCount: number;
}

export interface StudentAccountPayload {
  user: AuthUser;
  profile: StudentProfileSummary | null;
  preference: UserPreferenceSummary | null;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  privacyConsentAccepted?: boolean;
  aiProcessingConsent?: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UpdateProfileAndOnboardingRequest {
  fullName?: string;
  collegeName?: string | null;
  degree?: string | null;
  branch?: string | null;
  graduationYear?: number | null;
  cgpa?: number | null;
  activeBacklogs?: number;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
  skills?: string[];
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
  preferredRoles?: string[];
  preferredTypes?: OpportunityType[];
  preferredWorkModes?: WorkMode[];
  preferredLocations?: string[];
  minStipendInr?: number | null;
  minCtcLpa?: number | null;
  emailAlertsEnabled?: boolean;
  realtimeAlertsEnabled?: boolean;
  digestFrequency?: string;
  minMatchScore?: number;
  alertGradYears?: number[];
  includePossiblyEligibleAlerts?: boolean;
  telegramAlertsEnabled?: boolean;
  telegramChatId?: string | null;
  maxAlertsPerDay?: number;
  onboardingStep?: number;
  onboardingCompleted?: boolean;
}

export type PortalSupportLevel =
  | "GREENHOUSE_API_SCHEMA"
  | "LEVER_SCHEMA"
  | "PUBLIC_FORM_INSPECTED"
  | "MANUAL_ASSISTED";

export type ApplicationQuestionType =
  | "TEXT"
  | "TEXTAREA"
  | "SELECT"
  | "BOOLEAN"
  | "URL"
  | "EMAIL"
  | "NUMBER";

export type ApplicationQuestionSource =
  | "GREENHOUSE"
  | "LEVER"
  | "HTML_FORM"
  | "PREPARATION"
  | "CUSTOM";

export interface ApplicationQuestionDraft {
  id: string;
  prompt: string;
  fieldName: string;
  type: ApplicationQuestionType;
  required: boolean;
  options: string[];
  source: ApplicationQuestionSource;
  answer: string;
  approved: boolean;
  editedByUser: boolean;
  usedFacts: string[];
  missingFacts: string[];
}

export interface ResumeCandidateScore {
  resumeId: string;
  title: string;
  fileName: string;
  isPrimary: boolean;
  matchScore: number;
  eligibilityStatus: EligibilityStatus;
  matchedSkills: string[];
  reason: string;
}

export interface AutofillFieldMapping {
  fieldName: string;
  label: string;
  value: string;
  approved: boolean;
  source: string;
}

export interface AutofillBundle {
  portalSupportLevel: PortalSupportLevel;
  supported: boolean;
  portalUrl: string;
  compatibilityNotice: string;
  safetyGuarantee: string;
  prefillUrl: string | null;
  fieldMappings: AutofillFieldMapping[];
}

export interface ApplicationHistoryEntry {
  id: string;
  applicationId: string;
  previousStatus: ApplicationStatus | null;
  nextStatus: ApplicationStatus;
  action: string;
  note: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface ApplicationSummary {
  id: string;
  userId: string;
  jobId: string;
  resumeId: string | null;
  recommendedResumeId: string | null;
  status: ApplicationStatus;
  portalSupportLevel: PortalSupportLevel;
  portalCompatibilityNote: string | null;
  questions: ApplicationQuestionDraft[];
  allAnswersApproved: boolean;
  autofill: AutofillBundle | null;
  externalApplyUrl: string;
  portalOpenedAt: string | null;
  appliedAt: string | null;
  statusUpdatedAt: string;
  notes: string | null;
  job: JobSummary;
  resumeCandidates: ResumeCandidateScore[];
  history: ApplicationHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationListResponse {
  applications: ApplicationSummary[];
  countsByStatus: Record<ApplicationStatus, number>;
}

export interface PrepareApplicationRequest {
  jobId: string;
  resumeId?: string;
  initialStatus?: "INTERESTED" | "SAVED";
  allowExternalFetch?: boolean;
}

export interface UpdateApplicationRequest {
  status?: ApplicationStatus;
  resumeId?: string | null;
  notes?: string | null;
  recordPortalOpen?: boolean;
  confirmManualSubmission?: boolean;
  statusNote?: string;
}

export interface UpdateApplicationAnswersRequest {
  answers: Array<{
    questionId: string;
    answer?: string;
    approved?: boolean;
  }>;
  approveAll?: boolean;
}

export interface AddCustomQuestionRequest {
  prompt: string;
  type?: ApplicationQuestionType;
  required?: boolean;
}

export interface AdminQueueStatus {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

export interface AdminNotificationChannelStat {
  sent: number;
  failed: number;
  pending: number;
  skipped: number;
}

export interface AdminNotificationStats {
  totalNotifications: number;
  last24hNotifications: number;
  unreadNotifications: number;
  deliveriesByStatus: Record<DeliveryStatus, number>;
  deliveriesByChannel: Record<NotificationChannel, AdminNotificationChannelStat>;
}

export interface IngestionSourceCountBreakdown {
  linkedin: number;
  companyCareers: number;
  wellfound: number;
  greenhouse: number;
  workday: number;
}

export interface IngestionSourceErrorSummary {
  sourceId: string;
  sourceSlug: string;
  sourceName: string;
  adapterType: string;
  healthStatus: SourceHealthStatus;
  consecutiveFailures: number;
  lastErrorMessage: string | null;
  lastFetchedAt: string | null;
  lastSuccessAt: string | null;
}

export interface NativeWorkerStatusSummary {
  enabled: boolean;
  status: "idle" | "running" | "error" | "disabled";
  intervalMinutes: number;
  lastSyncAt: string | null;
  lastFailedSyncAt: string | null;
  nextScheduledSyncAt: string | null;
  lastErrorMessage: string | null;
  totalDiscovered: number;
  totalIngested: number;
  failedRequests: number;
  verifiedJobsCount: number;
  indexedJobsCount: number;
  lastRunStats: {
    discovered: number;
    accepted: number;
    rejected: number;
    created: number;
    updated: number;
  } | null;
}

export interface IngestionLiveStats {
  openVerifiedJobs: number;
  openInternships: number;
  openFresherJobs: number;
  countsBySource: IngestionSourceCountBreakdown;
  jobsDiscoveredToday: number;
  expiredOrClosedJobs: number;
  lastSuccessfulSyncAt: string | null;
  sourceErrors: IngestionSourceErrorSummary[];
  nativeWorker?: NativeWorkerStatusSummary;
}

export interface AdminOverviewStats {
  totalJobs: number;
  activeJobs: number;
  possiblyClosedJobs: number;
  expiredJobs: number;
  archivedJobs: number;
  jobsDiscoveredToday: number;
  jobsDiscoveredLast24h: number;
  duplicateCountTotal: number;
  duplicateCountToday: number;
  flaggedForReviewCount: number;
  sourceHealthCounts: Record<SourceHealthStatus, number>;
  activeSourcesCount: number;
  disabledSourcesCount: number;
  failedRunsLast24h: number;
  liveIngestionStats?: IngestionLiveStats;
  workerStatus: {
    redisStatus: string;
    redisLatencyMs?: number;
    notificationWorkerRunning: boolean;
    activeFetchRuns: number;
    lastFetchAt: string | null;
    queues: AdminQueueStatus[];
  };
  notificationStats: AdminNotificationStats;
}

export interface AdminSourceSummary extends JobSourceSummary {
  safeConfig: Record<string, unknown> | null;
  activeJobCount: number;
  totalJobCount: number;
  failedRunsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminFetchRunSummary extends FetchRunSummary {
  metadata: Record<string, unknown> | null;
}

export interface AdminJobInspectionSummary {
  id: string;
  title: string;
  slug: string;
  status: JobStatus;
  opportunityType: OpportunityType;
  workMode: WorkMode;
  location: string;
  isIndiaRemote: boolean;
  canonicalUrl: string;
  applyUrl: string;
  externalId: string | null;
  contentHash: string | null;
  minCgpa: number | null;
  maxActiveBacklogs: number | null;
  eligibleBranches: string[];
  eligibleDegrees: string[];
  eligibleGradYears: number[];
  stipendMin: number | null;
  stipendMax: number | null;
  ctcMinLpa: number | null;
  ctcMaxLpa: number | null;
  description: string;
  eligibilityNotes: string | null;
  needsReview: boolean;
  reviewReason: string | null;
  flaggedAt: string | null;
  lastSeenAt: string | null;
  missingRunCount: number;
  postedAt: string | null;
  createdAt: string;
  updatedAt: string;
  companyName: string;
  sourceId: string | null;
  sourceSlug: string | null;
  sourceName: string | null;
  skills: Array<{ name: string; normalizedName: string; isRequired: boolean }>;
}

export interface AdminAuditLogSummary {
  id: string;
  adminUserId: string;
  adminName: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  previousState: Record<string, unknown> | null;
  newState: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface UpdateAdminSourceRequest {
  isActive?: boolean;
  rateLimitMs?: number;
  reason?: string;
}

export interface ReviewAdminJobRequest {
  needsReview: boolean;
  reviewReason?: string | null;
  nextStatus?: "ACTIVE" | "POSSIBLY_CLOSED" | "ARCHIVED";
}

export interface RetrySourceResponse {
  source: AdminSourceSummary;
  mode: "queued" | "executed";
  message: string;
  fetchRun?: AdminFetchRunSummary | null;
}

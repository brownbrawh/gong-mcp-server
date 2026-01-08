/**
 * Gong API Type Definitions
 * Comprehensive types for all Gong API responses
 */

// ============================================================================
// Call Types
// ============================================================================

export interface GongCallParty {
  id: string;
  emailAddress?: string;
  name?: string;
  title?: string;
  userId?: string;
  speakerId?: string;
  context?: string[];
  affiliation?: "Internal" | "External" | "Unknown";
  phoneNumber?: string;
  methods?: string[];
}

export interface GongCallMetadata {
  id: string;
  url?: string;
  title?: string;
  scheduled?: string;
  started?: string;
  duration?: number;
  primaryUserId?: string;
  direction?: "Inbound" | "Outbound" | "Conference" | "Unknown";
  system?: string;
  scope?: "Internal" | "External" | "Conference";
  media?: "Video" | "Audio";
  language?: string;
  workspaceId?: string;
  sdrDisposition?: string;
  clientUniqueId?: string;
  customData?: string;
  purpose?: string;
  meetingUrl?: string;
  isPrivate?: boolean;
  calendarEventId?: string;
}

export interface GongCall extends GongCallMetadata {
  parties?: GongCallParty[];
  content?: GongCallContent;
  interaction?: GongCallInteraction;
  collaboration?: GongCallCollaboration;
}

export interface GongCallContent {
  topics?: GongTopic[];
  trackers?: GongTrackerOccurrence[];
  trackerOccurrences?: GongTrackerOccurrence[];
  pointsOfInterest?: GongPointOfInterest[];
  outline?: GongOutlineItem[];
  highlights?: GongHighlight[];
  callOutcome?: string;
  keyPoints?: string[];
}

export interface GongTopic {
  name: string;
  duration?: number;
  count?: number;
}

export interface GongTrackerOccurrence {
  // The Gong API may return tracker info with different field names depending on the endpoint
  // /v2/calls/extensive uses: name, id
  // Type definitions use: trackerName, trackerId
  trackerId?: string;
  trackerName?: string;
  // Alternative field names used by /v2/calls/extensive endpoint
  name?: string;
  id?: string;
  count?: number;
  type?: "KEYWORD" | "SMART";
  occurrences?: Array<{
    startTime?: number;
    speakerId?: string;
    phrases?: Array<{
      text: string;
      startTime?: number;
      endTime?: number;
    }>;
  }>;
}

export interface GongPointOfInterest {
  snippetStartTime?: number;
  snippetEndTime?: number;
  speakerId?: string;
  type?: string;
}

export interface GongOutlineItem {
  section?: string;
  startTime?: number;
  duration?: number;
  items?: string[];
}

export interface GongHighlight {
  text?: string;
  startTime?: number;
  speakerId?: string;
}

export interface GongCallInteraction {
  interactionStats?: GongInteractionStats;
  speakers?: GongSpeakerStats[];
  video?: GongVideoStats[];
  questions?: GongQuestion[];
}

export interface GongInteractionStats {
  talkRatio?: number;
  interactivity?: number;
  longestMonologue?: { duration?: number; speakerId?: string };
  patience?: number;
}

export interface GongSpeakerStats {
  speakerId?: string;
  visitorRole?: string;
  talkTime?: number;
  talkRatio?: number;
}

export interface GongVideoStats {
  name?: string;
  duration?: number;
}

export interface GongQuestion {
  text?: string;
  startTime?: number;
  speakerId?: string;
}

export interface GongCallCollaboration {
  publicComments?: GongComment[];
}

export interface GongComment {
  id?: string;
  audioStartTime?: number;
  audioEndTime?: number;
  commenterUserId?: string;
  comment?: string;
  posted?: string;
  inReplyTo?: string;
  duringCall?: boolean;
}

// ============================================================================
// Transcript Types
// ============================================================================

export interface GongTranscriptSegment {
  speakerId: string;
  topic?: string;
  sentences: GongSentence[];
}

export interface GongSentence {
  start: number;
  end?: number;
  text: string;
}

export interface GongCallTranscript {
  callId: string;
  transcript: GongTranscriptSegment[];
}

// ============================================================================
// User Types
// ============================================================================

export interface GongUser {
  id: string;
  emailAddress: string;
  created?: string;
  active?: boolean;
  emailAliases?: string[];
  trustedEmailAddress?: string;
  firstName?: string;
  lastName?: string;
  title?: string;
  phoneNumber?: string;
  extension?: string;
  personalMeetingUrls?: string[];
  settings?: GongUserSettings;
  managerId?: string;
  meetingConsentPageUrl?: string;
  spokenLanguages?: GongSpokenLanguage[];
}

export interface GongUserSettings {
  webConferencesRecorded?: boolean;
  preventWebConferenceRecording?: boolean;
  telephonyCallsImported?: boolean;
  emailsImported?: boolean;
  preventEmailsImport?: boolean;
  nonRecordedMeetingsImported?: boolean;
  gpiDialerEnabled?: boolean;
  calendarEnabled?: boolean;
}

export interface GongSpokenLanguage {
  language: string;
  primary?: boolean;
}

// ============================================================================
// Tracker Types
// Note: /v2/settings/trackers returns KEYWORD tracker definitions only.
// Smart tracker DEFINITIONS are not exposed via API.
// However, /v2/calls/extensive returns BOTH keyword AND smart tracker
// OCCURRENCES in calls (with type: "KEYWORD" or "SMART").
// ============================================================================

export interface GongLanguageKeywords {
  language: string;
  keywords?: string[];
  phrases?: string[];
}

export interface GongKeywordTracker {
  trackerId: string;
  trackerName: string;
  workspaceId?: string;
  languageKeywords?: GongLanguageKeywords[];
  affiliation?: "Anyone" | "Company" | "NonCompany";
  partOfQuestion?: boolean;
  saidAt?: "Anytime" | "First" | "Last";
  saidAtInterval?: number;
  saidAtUnit?: string;
  saidInTopics?: string[];
  saidInPartsOfCall?: string[];
  filterQuery?: string;
  created?: string;
  creatorUserId?: string;
  updated?: string;
  updaterUserId?: string;
}

// Legacy alias for backwards compatibility
export type GongTracker = GongKeywordTracker;

// ============================================================================
// Stats Types
// ============================================================================

export interface GongUserStats {
  userId: string;
  fromDate?: string;
  toDate?: string;
  stats?: {
    callsAsHost?: number;
    callsAttended?: number;
    callsGiven?: number;
    callsReceived?: number;
    talkRatio?: number;
    longestMonologue?: number;
    interactivity?: number;
    patience?: number;
    questionRate?: number;
  };
}

export interface GongActivityStats {
  fromDate?: string;
  toDate?: string;
  stats?: {
    totalCalls?: number;
    totalDuration?: number;
    averageDuration?: number;
    inboundCalls?: number;
    outboundCalls?: number;
    internalCalls?: number;
    externalCalls?: number;
  };
}

// ============================================================================
// API Response Types
// ============================================================================

export interface GongPaginatedResponse<T> {
  requestId?: string;
  records?: {
    totalRecords?: number;
    currentPageSize?: number;
    currentPageNumber?: number;
    cursor?: string;
  };
  data?: T;
}

export interface GongListCallsResponse {
  requestId?: string;
  records?: {
    totalRecords?: number;
    currentPageSize?: number;
    currentPageNumber?: number;
    cursor?: string;
  };
  calls: GongCallMetadata[];
}

export interface GongExtensiveCallsResponse {
  requestId?: string;
  records?: {
    totalRecords?: number;
    currentPageSize?: number;
    currentPageNumber?: number;
    cursor?: string;
  };
  calls: GongCall[];
}

export interface GongTranscriptsResponse {
  requestId?: string;
  records?: {
    totalRecords?: number;
    currentPageSize?: number;
    currentPageNumber?: number;
    cursor?: string;
  };
  callTranscripts: GongCallTranscript[];
}

export interface GongUsersResponse {
  requestId?: string;
  records?: {
    totalRecords?: number;
    currentPageSize?: number;
    currentPageNumber?: number;
    cursor?: string;
  };
  users: GongUser[];
}

export interface GongTrackersResponse {
  requestId?: string;
  trackers?: GongTracker[];
  keywordTrackers?: GongTracker[];  // Alternative field name in some API versions
}

// ============================================================================
// Request Filter Types
// ============================================================================

export interface GongCallFilter {
  fromDateTime?: string;
  toDateTime?: string;
  callIds?: string[];
  workspaceId?: string;
  primaryUserIds?: string[];
}

export interface GongContentSelector {
  context?: "None" | "Extended" | "Full";
  exposedFields?: {
    parties?: boolean;
    content?: {
      topics?: boolean;
      trackers?: boolean;
      trackerOccurrences?: boolean;
      pointsOfInterest?: boolean;
      outline?: boolean;
      highlights?: boolean;
      callOutcome?: boolean;
      keyPoints?: boolean;
    };
    interaction?: {
      interactionStats?: boolean;
      speakers?: boolean;
      video?: boolean;
      questions?: boolean;
    };
    collaboration?: {
      publicComments?: boolean;
    };
  };
}

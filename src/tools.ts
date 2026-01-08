/**
 * MCP Tool Definitions
 * All tools exposed by the Gong MCP server
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";

// ============================================================================
// CALLS TOOLS
// ============================================================================

export const LIST_CALLS_TOOL: Tool = {
  name: "gong_list_calls",
  description: `List Gong calls within a date range. Returns call metadata including ID, title, duration, participants, and more.

Use this to:
- Get recent calls for analysis
- Find calls by date range
- Get call IDs for transcript retrieval
- Filter calls by minimum duration (e.g., only calls 20+ minutes)

IMPORTANT: For large date ranges, use summaryOnly=true first to see counts, then use offset/limit to paginate through results in manageable batches.

Returns: Array of call objects with metadata (id, title, started, duration, direction, scope, parties, etc.)`,
  inputSchema: {
    type: "object",
    properties: {
      fromDateTime: {
        type: "string",
        description: "Start date/time in ISO 8601 format (e.g., '2024-01-01T00:00:00Z'). Defaults to 7 days ago.",
      },
      toDateTime: {
        type: "string",
        description: "End date/time in ISO 8601 format (e.g., '2024-01-31T23:59:59Z'). Defaults to now.",
      },
      maxCalls: {
        type: "number",
        description: "Maximum number of calls to fetch from API (default: 100, max: 2000). Increase for comprehensive analysis.",
      },
      minDuration: {
        type: "number",
        description: "Minimum call duration in seconds. Use 1200 for 20+ minute calls, 3600 for 1+ hour calls.",
      },
      maxDuration: {
        type: "number",
        description: "Maximum call duration in seconds.",
      },
      summaryOnly: {
        type: "boolean",
        description: "If true, returns only counts and summary stats without individual call data. Use this first to understand the data volume.",
      },
      offset: {
        type: "number",
        description: "Skip this many calls (after filtering). Use with limit for pagination through large result sets.",
      },
      limit: {
        type: "number",
        description: "Return only this many calls (after offset). Default: 50. Use smaller values to avoid context overload.",
      },
    },
  },
};

export const GET_CALL_TOOL: Tool = {
  name: "gong_get_call",
  description: `Get detailed information about a specific Gong call by its ID.

Returns comprehensive call data including:
- Basic metadata (title, duration, participants)
- Parties with names, emails, and affiliations
- Topics discussed and their duration
- Tracker occurrences with quotes
- Interaction stats (talk ratio, interactivity)
- Questions asked during the call
- Key points and highlights

Use this when you need full details about a specific call.`,
  inputSchema: {
    type: "object",
    properties: {
      callId: {
        type: "string",
        description: "The Gong call ID to retrieve",
      },
      includeTrackers: {
        type: "boolean",
        description: "Include tracker occurrences (default: true)",
      },
      includeTopics: {
        type: "boolean",
        description: "Include topics discussed (default: true)",
      },
      includeQuestions: {
        type: "boolean",
        description: "Include questions asked (default: true)",
      },
    },
    required: ["callId"],
  },
};

export const SEARCH_CALLS_TOOL: Tool = {
  name: "gong_search_calls",
  description: `Search Gong calls using various filters. Supports filtering by date, user, duration, direction, and more.

Filters available:
- Date range (fromDateTime, toDateTime)
- Primary user IDs (the call owner)
- Participant emails (anyone on the call)
- Call direction (Inbound/Outbound)
- Call scope (Internal/External)
- Duration range (min/max in seconds)
- Tracker IDs (calls mentioning specific trackers)

Returns calls matching ALL specified criteria.`,
  inputSchema: {
    type: "object",
    properties: {
      fromDateTime: {
        type: "string",
        description: "Start date/time in ISO 8601 format",
      },
      toDateTime: {
        type: "string",
        description: "End date/time in ISO 8601 format",
      },
      primaryUserIds: {
        type: "array",
        items: { type: "string" },
        description: "Filter by call owner user IDs",
      },
      participantEmails: {
        type: "array",
        items: { type: "string" },
        description: "Filter by participant email addresses",
      },
      direction: {
        type: "string",
        enum: ["Inbound", "Outbound", "Conference", "Unknown"],
        description: "Filter by call direction (Conference = video meetings, Unknown = unclassified)",
      },
      scope: {
        type: "string",
        enum: ["Internal", "External"],
        description: "Filter by call scope",
      },
      minDuration: {
        type: "number",
        description: "Minimum call duration in seconds",
      },
      maxDuration: {
        type: "number",
        description: "Maximum call duration in seconds",
      },
      trackerIds: {
        type: "array",
        items: { type: "string" },
        description: "Filter by tracker IDs mentioned in calls",
      },
    },
  },
};

// ============================================================================
// TRANSCRIPTS TOOLS
// ============================================================================

export const GET_TRANSCRIPTS_TOOL: Tool = {
  name: "gong_get_transcripts",
  description: `Get transcripts for one or more Gong calls. Returns the full conversation text with speaker identification.

Use this to:
- Analyze what was said in a call
- Search for specific topics or keywords
- Review customer feedback verbatim

Returns: Transcript segments with speaker IDs and timestamped sentences.`,
  inputSchema: {
    type: "object",
    properties: {
      callIds: {
        type: "array",
        items: { type: "string" },
        description: "Array of Gong call IDs to retrieve transcripts for (max 100 per request)",
      },
    },
    required: ["callIds"],
  },
};

export const GET_TRANSCRIPT_TEXT_TOOL: Tool = {
  name: "gong_get_transcript_text",
  description: `Get a single call's transcript as formatted readable text.

Returns the transcript in a clean format:
"Speaker 1: Hello, thanks for joining..."
"Speaker 2: Thanks for having me..."

Use this when you need the transcript as plain text for analysis or summarization.`,
  inputSchema: {
    type: "object",
    properties: {
      callId: {
        type: "string",
        description: "The Gong call ID to get transcript for",
      },
    },
    required: ["callId"],
  },
};

export const SEARCH_TRANSCRIPTS_TOOL: Tool = {
  name: "gong_search_transcripts",
  description: `Search for keywords or phrases across call transcripts. This is the most powerful tool for finding specific topics discussed in calls.

IMPORTANT: Gong's API does not support server-side transcript search, so this tool:
1. Fetches transcripts for the specified calls (in batches)
2. Searches for your keywords locally
3. Returns matching calls with relevant quotes and context

Use this to:
- Find calls where customers mentioned specific topics (e.g., "pricing", "competitor", "custom")
- Extract exact quotes mentioning certain keywords
- Identify patterns in customer conversations

For best results:
- First use gong_list_calls with summaryOnly=true to understand the volume
- Then use this tool with specific call IDs or let it fetch recent calls

Returns: Matching calls with call IDs, match counts, and relevant quotes with context.`,
  inputSchema: {
    type: "object",
    properties: {
      keywords: {
        type: "array",
        items: { type: "string" },
        description: "Keywords or phrases to search for (case-insensitive). Example: ['custom', 'our own', 'pricing']",
      },
      callIds: {
        type: "array",
        items: { type: "string" },
        description: "Specific call IDs to search within. If not provided, searches recent calls.",
      },
      fromDateTime: {
        type: "string",
        description: "Start date/time in ISO 8601 format. Used if callIds not provided.",
      },
      toDateTime: {
        type: "string",
        description: "End date/time in ISO 8601 format. Used if callIds not provided.",
      },
      maxCalls: {
        type: "number",
        description: "Maximum calls to search (default: 50). Keep low to avoid timeout.",
      },
      matchType: {
        type: "string",
        enum: ["any", "all"],
        description: "Match 'any' keyword (OR) or 'all' keywords (AND). Default: 'any'",
      },
      contextLines: {
        type: "number",
        description: "Number of sentences before/after match to include as context (default: 1)",
      },
    },
    required: ["keywords"],
  },
};

// ============================================================================
// AI INSIGHTS TOOLS
// ============================================================================

export const GET_AI_INSIGHTS_TOOL: Tool = {
  name: "gong_get_ai_insights",
  description: `Get AI-generated insights for specific calls. Returns Gong's AI analysis including:
- Call summary
- Key points and highlights
- Action items and next steps
- Brief summary (one-liner)

This uses Gong's /v2/calls/extensive endpoint with AI content fields enabled.
More efficient than reading full transcripts when you just need high-level insights.

Use this to:
- Quickly understand what a call was about
- Get action items without reading transcripts
- Summarize multiple calls efficiently`,
  inputSchema: {
    type: "object",
    properties: {
      callIds: {
        type: "array",
        items: { type: "string" },
        description: "Array of call IDs to get AI insights for (max 20 per request)",
      },
    },
    required: ["callIds"],
  },
};

// ============================================================================
// USERS TOOLS
// ============================================================================

export const LIST_USERS_TOOL: Tool = {
  name: "gong_list_users",
  description: `List all Gong users in the workspace.

Returns user information including:
- User ID (for use in other API calls)
- Email address
- First and last name
- Title/role
- Manager ID
- Active status
- Settings (recording preferences, etc.)

Use this to:
- Find user IDs for filtering calls
- See team structure
- Check user settings`,
  inputSchema: {
    type: "object",
    properties: {},
  },
};

export const GET_USER_TOOL: Tool = {
  name: "gong_get_user",
  description: `Get details for a specific Gong user by their user ID.

Returns full user profile including contact info, settings, and manager.`,
  inputSchema: {
    type: "object",
    properties: {
      userId: {
        type: "string",
        description: "The Gong user ID to retrieve",
      },
    },
    required: ["userId"],
  },
};

export const GET_USER_STATS_TOOL: Tool = {
  name: "gong_get_user_stats",
  description: `Get activity statistics for one or more users over a date range.

Returns stats like:
- Number of calls hosted/attended
- Average talk ratio
- Interactivity score
- Question rate
- Longest monologue

Use this to:
- Analyze rep performance
- Track team activity
- Compare user metrics

Note: Date format is YYYY-MM-DD (not ISO datetime)`,
  inputSchema: {
    type: "object",
    properties: {
      userIds: {
        type: "array",
        items: { type: "string" },
        description: "Array of user IDs to get stats for",
      },
      fromDate: {
        type: "string",
        description: "Start date in YYYY-MM-DD format (e.g., '2025-01-01')",
      },
      toDate: {
        type: "string",
        description: "End date in YYYY-MM-DD format (e.g., '2025-01-31')",
      },
    },
    required: ["userIds", "fromDate", "toDate"],
  },
};

// ============================================================================
// TRACKERS TOOLS
// ============================================================================

export const GET_TRACKERS_TOOL: Tool = {
  name: "gong_get_trackers",
  description: `Get keyword tracker definitions from your Gong workspace.

NOTE: This returns KEYWORD tracker definitions only. Smart tracker definitions are not exposed via API.
However, when you retrieve call data with gong_get_call, you will see BOTH keyword AND smart tracker
occurrences (with type: "KEYWORD" or "SMART") because those come from /v2/calls/extensive endpoint.

Returns:
- Tracker ID (for filtering calls)
- Tracker name
- Keywords/phrases being tracked
- Configuration (affiliation, timing rules, etc.)

Use this to:
- See what keyword trackers are configured
- Get tracker IDs for call filtering
- Review tracker configuration`,
  inputSchema: {
    type: "object",
    properties: {},
  },
};

// ============================================================================
// UTILITY TOOLS
// ============================================================================

export const TEST_CONNECTION_TOOL: Tool = {
  name: "gong_test_connection",
  description: `Test the Gong API connection and credentials.

Returns success/failure status and a count of recent calls if successful.
Use this to verify the MCP is properly configured.`,
  inputSchema: {
    type: "object",
    properties: {},
  },
};

// ============================================================================
// ALL TOOLS EXPORT
// ============================================================================

export const ALL_TOOLS: Tool[] = [
  // Calls
  LIST_CALLS_TOOL,
  GET_CALL_TOOL,
  SEARCH_CALLS_TOOL,
  // Transcripts
  GET_TRANSCRIPTS_TOOL,
  GET_TRANSCRIPT_TEXT_TOOL,
  SEARCH_TRANSCRIPTS_TOOL,
  // AI Insights
  GET_AI_INSIGHTS_TOOL,
  // Users
  LIST_USERS_TOOL,
  GET_USER_TOOL,
  GET_USER_STATS_TOOL,
  // Trackers
  GET_TRACKERS_TOOL,
  // Utility
  TEST_CONNECTION_TOOL,
];

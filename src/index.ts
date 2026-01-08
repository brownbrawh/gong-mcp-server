#!/usr/bin/env node

/**
 * Gong MCP Server (Robust Edition)
 *
 * A comprehensive MCP server for Claude Code that provides full access
 * to Gong's sales call intelligence platform.
 *
 * Features:
 * - List and search calls with filtering
 * - Get detailed call information with trackers and topics
 * - Retrieve call transcripts
 * - List and search users
 * - Get user activity statistics
 * - Access tracker definitions
 * - Automatic rate limiting and pagination
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import dotenv from "dotenv";

import { GongClient } from "./client.js";
import { ALL_TOOLS } from "./tools.js";

// Redirect console to stderr (MCP requirement - stdout is for protocol)
const originalConsole = { ...console };
console.log = (...args) => originalConsole.error("[gong-mcp]", ...args);
console.info = (...args) => originalConsole.error("[gong-mcp]", ...args);
console.warn = (...args) => originalConsole.error("[gong-mcp] WARN:", ...args);
console.error = (...args) => originalConsole.error("[gong-mcp] ERROR:", ...args);

// Load environment variables
dotenv.config();

// ============================================================================
// Configuration
// ============================================================================

const GONG_ACCESS_KEY = process.env.GONG_ACCESS_KEY;
const GONG_ACCESS_SECRET = process.env.GONG_ACCESS_SECRET;
const GONG_API_BASE_URL = process.env.GONG_API_BASE_URL || "https://api.gong.io";

if (!GONG_ACCESS_KEY || !GONG_ACCESS_SECRET) {
  console.error("Missing required environment variables: GONG_ACCESS_KEY and GONG_ACCESS_SECRET");
  console.error("Get these from: Gong Admin > Settings > Ecosystem > API");
  process.exit(1);
}

// Initialize Gong client
const gongClient = new GongClient({
  accessKey: GONG_ACCESS_KEY,
  accessSecret: GONG_ACCESS_SECRET,
  baseUrl: GONG_API_BASE_URL,
});

// ============================================================================
// MCP Server Setup
// ============================================================================

const server = new Server(
  {
    name: "gong-mcp-robust",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// ============================================================================
// Tool Handlers
// ============================================================================

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: ALL_TOOLS,
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      // ========================================
      // CALLS HANDLERS
      // ========================================
      case "gong_list_calls": {
        const params = args as {
          fromDateTime?: string;
          toDateTime?: string;
          maxCalls?: number;
          minDuration?: number;
          maxDuration?: number;
          summaryOnly?: boolean;
          offset?: number;
          limit?: number;
        };

        // Default to last 7 days if no dates provided
        const now = new Date();
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        const response = await gongClient.listAllCalls({
          fromDateTime: params.fromDateTime || weekAgo.toISOString(),
          toDateTime: params.toDateTime || now.toISOString(),
          maxCalls: params.maxCalls || 100,
        });

        // Apply duration filtering (client-side since Gong API doesn't support this)
        let filteredCalls = response.calls;
        if (params.minDuration) {
          filteredCalls = filteredCalls.filter((c) => (c.duration || 0) >= params.minDuration!);
        }
        if (params.maxDuration) {
          filteredCalls = filteredCalls.filter((c) => (c.duration || 0) <= params.maxDuration!);
        }

        const totalFiltered = filteredCalls.length;

        // If summaryOnly, return just statistics
        if (params.summaryOnly) {
          // Calculate duration stats
          const durations = filteredCalls.map((c) => c.duration || 0);
          const avgDuration = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
          const maxDur = Math.max(...durations, 0);
          const minDur = durations.length > 0 ? Math.min(...durations) : 0;

          // Count by direction and scope
          const byDirection: Record<string, number> = {};
          const byScope: Record<string, number> = {};
          filteredCalls.forEach((c) => {
            const dir = c.direction || "Unknown";
            const scope = c.scope || "Unknown";
            byDirection[dir] = (byDirection[dir] || 0) + 1;
            byScope[scope] = (byScope[scope] || 0) + 1;
          });

          return {
            content: [{
              type: "text",
              text: JSON.stringify({
                summary: true,
                totalCallsFetched: response.calls.length,
                totalCallsAfterFilter: totalFiltered,
                filters: {
                  minDuration: params.minDuration ? `${params.minDuration}s (${Math.round(params.minDuration / 60)} min)` : null,
                  maxDuration: params.maxDuration ? `${params.maxDuration}s (${Math.round(params.maxDuration / 60)} min)` : null,
                },
                stats: {
                  avgDurationMinutes: Math.round(avgDuration / 60),
                  maxDurationMinutes: Math.round(maxDur / 60),
                  minDurationMinutes: Math.round(minDur / 60),
                  byDirection,
                  byScope,
                },
                pagination: {
                  totalCalls: totalFiltered,
                  recommendedBatchSize: 50,
                  totalBatches: Math.ceil(totalFiltered / 50),
                  hint: "Use offset and limit parameters to paginate through results. Example: offset=0, limit=50 for first batch.",
                },
              }, null, 2),
            }],
          };
        }

        // Apply offset and limit for pagination
        const offset = params.offset || 0;
        const limit = params.limit || 50; // Default to 50 to prevent context overload
        const paginatedCalls = filteredCalls.slice(offset, offset + limit);

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              totalCalls: totalFiltered,
              totalBeforeFilter: response.calls.length,
              pagination: {
                offset,
                limit,
                returned: paginatedCalls.length,
                hasMore: offset + limit < totalFiltered,
                nextOffset: offset + limit < totalFiltered ? offset + limit : null,
                remaining: Math.max(0, totalFiltered - offset - limit),
              },
              filters: {
                minDuration: params.minDuration ? `${params.minDuration}s (${Math.round(params.minDuration / 60)} min)` : null,
                maxDuration: params.maxDuration ? `${params.maxDuration}s (${Math.round(params.maxDuration / 60)} min)` : null,
              },
              calls: paginatedCalls.map((call) => ({
                id: call.id,
                title: call.title,
                started: call.started,
                duration: call.duration,
                durationMinutes: call.duration ? Math.round(call.duration / 60) : null,
                direction: call.direction,
                scope: call.scope,
                system: call.system,
                primaryUserId: call.primaryUserId,
                url: call.url,
              })),
            }, null, 2),
          }],
        };
      }

      case "gong_get_call": {
        const params = args as {
          callId: string;
          includeTrackers?: boolean;
          includeTopics?: boolean;
          includeQuestions?: boolean;
        };

        if (!params.callId) {
          throw new Error("callId is required");
        }

        const response = await gongClient.getCallById(params.callId, {
          includeTrackers: params.includeTrackers ?? true,
          includeTopics: params.includeTopics ?? true,
          includeQuestions: params.includeQuestions ?? true,
        });

        const call = response.calls[0];
        if (!call) {
          throw new Error(`Call not found: ${params.callId}`);
        }

        // Fetch tracker definitions to get names (API returns IDs in call data)
        let trackerNameMap: Record<string, string> = {};
        if (params.includeTrackers !== false && call.content?.trackers?.length) {
          try {
            const trackersResponse = await gongClient.getTrackers();
            const trackers = trackersResponse.trackers || [];
            trackerNameMap = trackers.reduce((acc, t) => {
              if (t.trackerId) {
                acc[t.trackerId] = t.trackerName || "Unknown";
              }
              return acc;
            }, {} as Record<string, string>);
          } catch (e) {
            // If tracker lookup fails, continue without names
            console.warn("Failed to fetch tracker definitions:", e);
          }
        }

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              id: call.id,
              title: call.title,
              url: call.url,
              started: call.started,
              duration: call.duration,
              durationMinutes: call.duration ? Math.round(call.duration / 60) : null,
              direction: call.direction,
              scope: call.scope,
              system: call.system,
              language: call.language,
              primaryUserId: call.primaryUserId,
              parties: call.parties?.map((p) => ({
                name: p.name,
                email: p.emailAddress,
                title: p.title,
                affiliation: p.affiliation,
                speakerId: p.speakerId,
              })),
              content: {
                topics: call.content?.topics,
                trackers: call.content?.trackers?.map((t) => {
                  // Get tracker ID from either field name variation
                  const trackerId = t.trackerId || t.id || "";
                  // Look up name from tracker definitions, fall back to direct field or Unknown
                  const trackerName = trackerNameMap[trackerId] || t.trackerName || t.name || "Unknown";
                  return {
                    name: trackerName,
                    id: trackerId || "Unknown",
                    count: t.count || 0,
                    type: t.type || "Unknown",
                    // Include occurrences if available (with quotes/snippets)
                    occurrences: t.occurrences?.slice(0, 5).map((occ) => ({
                      speakerId: occ.speakerId,
                      startTime: occ.startTime,
                      phrases: occ.phrases?.map((p) => p.text),
                    })),
                  };
                }),
                // Also include trackerOccurrences if different from trackers
                trackerOccurrences: call.content?.trackerOccurrences?.length !== call.content?.trackers?.length
                  ? call.content?.trackerOccurrences?.map((t) => {
                      const trackerId = t.trackerId || t.id || "";
                      const trackerName = trackerNameMap[trackerId] || t.trackerName || t.name || "Unknown";
                      return {
                        name: trackerName,
                        id: trackerId || "Unknown",
                        count: t.count || 0,
                      };
                    })
                  : undefined,
                keyPoints: call.content?.keyPoints,
                callOutcome: call.content?.callOutcome,
                highlights: call.content?.highlights,
              },
              interaction: {
                stats: call.interaction?.interactionStats,
                speakers: call.interaction?.speakers,
                questions: Array.isArray(call.interaction?.questions)
                  ? call.interaction.questions.map((q) => ({
                      text: q.text,
                      speakerId: q.speakerId,
                    }))
                  : [],
              },
              comments: call.collaboration?.publicComments,
            }, null, 2),
          }],
        };
      }

      case "gong_search_calls": {
        const params = args as {
          fromDateTime?: string;
          toDateTime?: string;
          primaryUserIds?: string[];
          participantEmails?: string[];
          direction?: "Inbound" | "Outbound" | "Conference" | "Unknown";
          scope?: "Internal" | "External";
          minDuration?: number;
          maxDuration?: number;
          trackerIds?: string[];
        };

        const response = await gongClient.searchCalls(params);

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              totalCalls: response.calls.length,
              calls: response.calls.map((call) => ({
                id: call.id,
                title: call.title,
                started: call.started,
                duration: call.duration,
                durationMinutes: call.duration ? Math.round(call.duration / 60) : null,
                direction: call.direction,
                scope: call.scope,
                primaryUserId: call.primaryUserId,
                parties: call.parties?.map((p) => ({
                  name: p.name,
                  email: p.emailAddress,
                  affiliation: p.affiliation,
                })),
                trackers: call.content?.trackers?.map((t) => t.trackerName),
                topics: call.content?.topics?.map((t) => t.name),
              })),
            }, null, 2),
          }],
        };
      }

      // ========================================
      // TRANSCRIPTS HANDLERS
      // ========================================
      case "gong_get_transcripts": {
        const params = args as { callIds: string[] };

        if (!params.callIds || !params.callIds.length) {
          throw new Error("callIds array is required");
        }

        if (params.callIds.length > 100) {
          throw new Error("Maximum 100 call IDs per request");
        }

        const response = await gongClient.getTranscripts(params.callIds);

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              transcriptCount: response.callTranscripts.length,
              transcripts: response.callTranscripts.map((t) => ({
                callId: t.callId,
                segments: t.transcript.map((seg) => ({
                  speakerId: seg.speakerId,
                  topic: seg.topic,
                  sentences: seg.sentences.map((s) => ({
                    start: s.start,
                    text: s.text,
                  })),
                })),
              })),
            }, null, 2),
          }],
        };
      }

      case "gong_get_transcript_text": {
        const params = args as { callId: string };

        if (!params.callId) {
          throw new Error("callId is required");
        }

        const text = await gongClient.getTranscriptText(params.callId);

        if (!text) {
          return {
            content: [{
              type: "text",
              text: "No transcript available for this call.",
            }],
          };
        }

        return {
          content: [{
            type: "text",
            text: text,
          }],
        };
      }

      case "gong_search_transcripts": {
        const params = args as {
          keywords: string[];
          callIds?: string[];
          fromDateTime?: string;
          toDateTime?: string;
          maxCalls?: number;
          matchType?: "any" | "all";
          contextLines?: number;
        };

        if (!params.keywords || !params.keywords.length) {
          throw new Error("keywords array is required");
        }

        const maxCalls = params.maxCalls || 50;
        const matchType = params.matchType || "any";
        const contextLines = params.contextLines || 1;

        // Get call IDs to search
        let callIdsToSearch: string[] = [];

        if (params.callIds && params.callIds.length > 0) {
          callIdsToSearch = params.callIds.slice(0, maxCalls);
        } else {
          // Fetch recent calls
          const now = new Date();
          const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

          const callsResponse = await gongClient.listAllCalls({
            fromDateTime: params.fromDateTime || weekAgo.toISOString(),
            toDateTime: params.toDateTime || now.toISOString(),
            maxCalls: maxCalls,
          });

          callIdsToSearch = callsResponse.calls.map((c) => c.id);
        }

        if (callIdsToSearch.length === 0) {
          return {
            content: [{
              type: "text",
              text: JSON.stringify({
                message: "No calls found in the specified date range.",
                callsSearched: 0,
                matches: [],
              }, null, 2),
            }],
          };
        }

        // Fetch transcripts in batches of 10 to avoid overwhelming the API
        const batchSize = 10;
        const allMatches: Array<{
          callId: string;
          matchCount: number;
          keywordsFound: string[];
          quotes: Array<{ text: string; context: string; keyword: string }>;
        }> = [];

        for (let i = 0; i < callIdsToSearch.length; i += batchSize) {
          const batchIds = callIdsToSearch.slice(i, i + batchSize);

          try {
            const transcriptsResponse = await gongClient.getTranscripts(batchIds);

            for (const callTranscript of transcriptsResponse.callTranscripts) {
              const callMatches: {
                callId: string;
                matchCount: number;
                keywordsFound: Set<string>;
                quotes: Array<{ text: string; context: string; keyword: string }>;
              } = {
                callId: callTranscript.callId,
                matchCount: 0,
                keywordsFound: new Set(),
                quotes: [],
              };

              // Flatten all sentences with their indices for context
              const allSentences: Array<{ text: string; speakerId: string; index: number }> = [];
              for (const segment of callTranscript.transcript) {
                for (const sentence of segment.sentences) {
                  if (sentence.text?.trim()) {
                    allSentences.push({
                      text: sentence.text.trim(),
                      speakerId: segment.speakerId || "Unknown",
                      index: allSentences.length,
                    });
                  }
                }
              }

              // Search for keywords
              const keywordsLower = params.keywords.map((k) => k.toLowerCase());

              for (let idx = 0; idx < allSentences.length; idx++) {
                const sentence = allSentences[idx];
                const textLower = sentence.text.toLowerCase();

                for (const keyword of keywordsLower) {
                  if (textLower.includes(keyword)) {
                    callMatches.matchCount++;
                    callMatches.keywordsFound.add(keyword);

                    // Build context
                    const contextStart = Math.max(0, idx - contextLines);
                    const contextEnd = Math.min(allSentences.length - 1, idx + contextLines);
                    const contextSentences = allSentences
                      .slice(contextStart, contextEnd + 1)
                      .map((s) => `[${s.speakerId}]: ${s.text}`)
                      .join(" ");

                    // Avoid duplicate quotes
                    if (!callMatches.quotes.some((q) => q.text === sentence.text)) {
                      callMatches.quotes.push({
                        text: sentence.text,
                        context: contextSentences,
                        keyword: keyword,
                      });
                    }
                  }
                }
              }

              // Check if call matches based on matchType
              const foundKeywords = Array.from(callMatches.keywordsFound);
              const matchesAll = keywordsLower.every((k) => foundKeywords.includes(k));
              const matchesAny = foundKeywords.length > 0;

              if ((matchType === "all" && matchesAll) || (matchType === "any" && matchesAny)) {
                allMatches.push({
                  callId: callMatches.callId,
                  matchCount: callMatches.matchCount,
                  keywordsFound: foundKeywords,
                  quotes: callMatches.quotes.slice(0, 10), // Limit quotes per call
                });
              }
            }
          } catch (err) {
            console.error(`Error fetching transcripts for batch starting at ${i}:`, err);
            // Continue with other batches
          }
        }

        // Sort by match count
        allMatches.sort((a, b) => b.matchCount - a.matchCount);

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              searchParams: {
                keywords: params.keywords,
                matchType,
                contextLines,
              },
              summary: {
                callsSearched: callIdsToSearch.length,
                callsWithMatches: allMatches.length,
                totalMatches: allMatches.reduce((sum, m) => sum + m.matchCount, 0),
              },
              matches: allMatches.slice(0, 20), // Limit to top 20 matching calls
            }, null, 2),
          }],
        };
      }

      // ========================================
      // AI INSIGHTS HANDLERS
      // ========================================
      case "gong_get_ai_insights": {
        const params = args as { callIds: string[] };

        if (!params.callIds || !params.callIds.length) {
          throw new Error("callIds array is required");
        }

        if (params.callIds.length > 20) {
          throw new Error("Maximum 20 call IDs per request for AI insights");
        }

        // Use the extensive endpoint with AI content fields
        const response = await gongClient.getExtensiveCalls({
          filter: { callIds: params.callIds },
          contentSelector: {
            context: "Extended",
            exposedFields: {
              parties: true,
              content: {
                topics: true,
                keyPoints: true,
                callOutcome: true,
                highlights: true,
              },
              interaction: {
                interactionStats: true,
                questions: true,
              },
            },
          },
        });

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              callCount: response.calls.length,
              insights: response.calls.map((call) => ({
                callId: call.id,
                title: call.title,
                started: call.started,
                durationMinutes: call.duration ? Math.round(call.duration / 60) : null,
                parties: call.parties?.map((p) => ({
                  name: p.name,
                  email: p.emailAddress,
                  affiliation: p.affiliation,
                })),
                aiInsights: {
                  keyPoints: call.content?.keyPoints || [],
                  callOutcome: call.content?.callOutcome,
                  highlights: call.content?.highlights?.map((h) => h.text) || [],
                  topics: call.content?.topics?.map((t) => ({
                    name: t.name,
                    durationSeconds: t.duration,
                  })) || [],
                  questionsAsked: Array.isArray(call.interaction?.questions)
                    ? call.interaction.questions.map((q) => q.text)
                    : [],
                },
                interactionStats: call.interaction?.interactionStats,
              })),
            }, null, 2),
          }],
        };
      }

      // ========================================
      // USERS HANDLERS
      // ========================================
      case "gong_list_users": {
        const users = await gongClient.listAllUsers();

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              totalUsers: users.length,
              users: users.map((u) => ({
                id: u.id,
                email: u.emailAddress,
                firstName: u.firstName,
                lastName: u.lastName,
                title: u.title,
                active: u.active,
                managerId: u.managerId,
              })),
            }, null, 2),
          }],
        };
      }

      case "gong_get_user": {
        const params = args as { userId: string };

        if (!params.userId) {
          throw new Error("userId is required");
        }

        const user = await gongClient.getUser(params.userId);

        if (!user) {
          throw new Error(`User not found: ${params.userId}`);
        }

        return {
          content: [{
            type: "text",
            text: JSON.stringify(user, null, 2),
          }],
        };
      }

      case "gong_get_user_stats": {
        const params = args as {
          userIds: string[];
          fromDate: string;
          toDate: string;
        };

        if (!params.userIds || !params.userIds.length) {
          throw new Error("userIds array is required");
        }
        if (!params.fromDate || !params.toDate) {
          throw new Error("fromDate and toDate are required (YYYY-MM-DD format)");
        }

        // Validate date format (YYYY-MM-DD)
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(params.fromDate) || !dateRegex.test(params.toDate)) {
          throw new Error("Dates must be in YYYY-MM-DD format (e.g., '2025-01-01')");
        }

        const stats = await gongClient.getUserStats({
          userIds: params.userIds,
          fromDate: params.fromDate,
          toDate: params.toDate,
        });

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              userCount: stats.length,
              stats: stats,
            }, null, 2),
          }],
        };
      }

      // ========================================
      // TRACKERS HANDLERS
      // ========================================
      case "gong_get_trackers": {
        try {
          const response = await gongClient.getTrackers();

          // Handle case where trackers might be undefined, null, or empty
          // The API might return { trackers: null } or { trackers: undefined } or just {}
          const trackers = Array.isArray(response?.trackers) ? response.trackers : [];

          // If no trackers found, provide diagnostic info
          if (trackers.length === 0) {
            return {
              content: [{
                type: "text",
                text: JSON.stringify({
                  trackerCount: 0,
                  trackers: [],
                  diagnostic: {
                    message: "No trackers returned from API. Possible causes:",
                    possibleCauses: [
                      "1. API key may lack 'api:settings:trackers:read' scope",
                      "2. No trackers configured in the Gong workspace",
                      "3. Trackers not enabled for 'API request results' in Gong settings",
                    ],
                    recommendation: "Check Gong Admin > Settings > Ecosystem > API to verify API key scopes",
                  },
                }, null, 2),
              }],
            };
          }

          return {
            content: [{
              type: "text",
              text: JSON.stringify({
                trackerCount: trackers.length,
                trackers: trackers.map((t) => {
                  // Extract keywords/phrases from languageKeywords array
                  const allKeywords: string[] = [];
                  const allPhrases: string[] = [];
                  const languages: string[] = [];

                  if (t?.languageKeywords && Array.isArray(t.languageKeywords)) {
                    for (const lk of t.languageKeywords) {
                      if (lk.language) languages.push(lk.language);
                      if (lk.keywords) allKeywords.push(...lk.keywords);
                      if (lk.phrases) allPhrases.push(...lk.phrases);
                    }
                  }

                  return {
                    id: t?.trackerId || "unknown",
                    name: t?.trackerName || "Unknown Tracker",
                    workspaceId: t?.workspaceId,
                    languages: languages.length > 0 ? languages : undefined,
                    keywords: allKeywords.length > 0 ? allKeywords : undefined,
                    phrases: allPhrases.length > 0 ? allPhrases : undefined,
                    affiliation: t?.affiliation,
                    partOfQuestion: t?.partOfQuestion,
                    saidAt: t?.saidAt,
                    saidAtInterval: t?.saidAtInterval,
                    saidInTopics: t?.saidInTopics,
                    filterQuery: t?.filterQuery,
                    created: t?.created,
                    creatorUserId: t?.creatorUserId,
                    updated: t?.updated,
                    updaterUserId: t?.updaterUserId,
                  };
                }),
              }, null, 2),
            }],
          };
        } catch (err) {
          // If there's any error fetching trackers, return empty list with message
          const errorMsg = err instanceof Error ? err.message : String(err);
          console.error("Error fetching trackers:", errorMsg);

          return {
            content: [{
              type: "text",
              text: JSON.stringify({
                trackerCount: 0,
                trackers: [],
                error: errorMsg,
                diagnostic: {
                  message: "API error while fetching trackers",
                  possibleCauses: [
                    "1. API key may lack 'api:settings:trackers:read' scope",
                    "2. Network or authentication issue",
                    "3. Rate limiting (HTTP 429)",
                  ],
                },
              }, null, 2),
            }],
          };
        }
      }

      // ========================================
      // UTILITY HANDLERS
      // ========================================
      case "gong_test_connection": {
        const result = await gongClient.testConnection();

        return {
          content: [{
            type: "text",
            text: JSON.stringify(result, null, 2),
          }],
        };
      }

      // ========================================
      // UNKNOWN TOOL
      // ========================================
      default:
        return {
          content: [{
            type: "text",
            text: `Unknown tool: ${name}`,
          }],
          isError: true,
        };
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`Tool ${name} failed:`, errorMessage);

    return {
      content: [{
        type: "text",
        text: `Error: ${errorMessage}`,
      }],
      isError: true,
    };
  }
});

// ============================================================================
// Server Startup
// ============================================================================

async function main() {
  console.log("Starting Gong MCP server...");
  console.log(`API Base URL: ${GONG_API_BASE_URL}`);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.log("Gong MCP server running");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});

/**
 * Gong API Client
 * Handles all HTTP requests to Gong API with rate limiting and pagination
 */

import axios, { AxiosInstance, AxiosError } from "axios";
import {
  GongListCallsResponse,
  GongExtensiveCallsResponse,
  GongTranscriptsResponse,
  GongUsersResponse,
  GongTrackersResponse,
  GongCallFilter,
  GongContentSelector,
  GongUser,
  GongUserStats,
} from "./types.js";

export interface GongClientConfig {
  accessKey: string;
  accessSecret: string;
  baseUrl?: string;
}

export class GongClient {
  private client: AxiosInstance;
  private lastRequestTime: number = 0;
  private minRequestInterval: number = 340; // 340ms = ~3 requests/sec (Gong limit)
  private maxRetries: number = 3;
  private retryDelay: number = 1000; // 1 second base delay

  constructor(config: GongClientConfig) {
    const { accessKey, accessSecret, baseUrl = "https://api.gong.io" } = config;

    // Create Basic Auth header
    const credentials = Buffer.from(`${accessKey}:${accessSecret}`).toString("base64");

    this.client = axios.create({
      baseURL: baseUrl,
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/json",
      },
      timeout: 60000, // 60 second timeout
    });
  }

  /**
   * Retry helper for transient failures
   */
  private async withRetry<T>(operation: () => Promise<T>, operationName: string): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // Don't retry client errors (4xx except 429)
        if (axios.isAxiosError(error) && error.response) {
          const status = error.response.status;
          if (status >= 400 && status < 500 && status !== 429) {
            throw error;
          }
        }

        // Log retry attempt
        console.warn(
          `${operationName} failed (attempt ${attempt}/${this.maxRetries}): ${lastError.message}`
        );

        if (attempt < this.maxRetries) {
          // Exponential backoff with jitter
          const delay = this.retryDelay * Math.pow(2, attempt - 1) + Math.random() * 500;
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    throw lastError || new Error(`${operationName} failed after ${this.maxRetries} attempts`);
  }

  /**
   * Rate limiter to respect Gong's 3 requests/second limit
   */
  private async rateLimit(): Promise<void> {
    const now = Date.now();
    const elapsed = now - this.lastRequestTime;
    if (elapsed < this.minRequestInterval) {
      await new Promise((resolve) => setTimeout(resolve, this.minRequestInterval - elapsed));
    }
    this.lastRequestTime = Date.now();
  }

  /**
   * Handle API errors with descriptive messages
   */
  private handleError(error: unknown): never {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<{ message?: string; errors?: string[] }>;
      if (axiosError.response) {
        const status = axiosError.response.status;
        const data = axiosError.response.data;

        if (status === 401) {
          throw new Error("Authentication failed: Check your GONG_ACCESS_KEY and GONG_ACCESS_SECRET");
        } else if (status === 403) {
          throw new Error("Access denied: Your API key lacks permission for this operation");
        } else if (status === 429) {
          throw new Error("Rate limit exceeded: Too many requests. Please wait before retrying");
        } else if (status === 404) {
          throw new Error("Resource not found: The requested resource does not exist");
        } else {
          throw new Error(`Gong API error (${status}): ${data?.message || axiosError.message}`);
        }
      } else if (axiosError.code === "ECONNABORTED") {
        throw new Error("Request timeout: The Gong API took too long to respond");
      }
    }
    throw new Error(`Unexpected error: ${error instanceof Error ? error.message : String(error)}`);
  }

  // ============================================================================
  // CALLS API
  // ============================================================================

  /**
   * List calls with optional filtering
   * GET /v2/calls
   */
  async listCalls(params: {
    fromDateTime?: string;
    toDateTime?: string;
    workspaceId?: string;
    cursor?: string;
  } = {}): Promise<GongListCallsResponse> {
    return this.withRetry(async () => {
      await this.rateLimit();
      try {
        const response = await this.client.get<GongListCallsResponse>("/v2/calls", { params });
        return response.data;
      } catch (error) {
        this.handleError(error);
      }
    }, "listCalls");
  }

  /**
   * List all calls with automatic pagination
   */
  async listAllCalls(params: {
    fromDateTime?: string;
    toDateTime?: string;
    workspaceId?: string;
    maxCalls?: number;
  } = {}): Promise<GongListCallsResponse> {
    const { maxCalls = 1000, ...queryParams } = params;
    const allCalls: GongListCallsResponse["calls"] = [];
    let cursor: string | undefined;
    let totalRecords = 0;

    do {
      const response = await this.listCalls({ ...queryParams, cursor });
      allCalls.push(...response.calls);
      cursor = response.records?.cursor;
      totalRecords = response.records?.totalRecords || allCalls.length;

      if (allCalls.length >= maxCalls) break;
    } while (cursor);

    return {
      calls: allCalls.slice(0, maxCalls),
      records: { totalRecords, currentPageSize: allCalls.length },
    };
  }

  /**
   * Get extensive call data with content, interaction, and collaboration details
   * POST /v2/calls/extensive
   */
  async getExtensiveCalls(params: {
    filter: GongCallFilter;
    contentSelector?: GongContentSelector;
    cursor?: string;
  }): Promise<GongExtensiveCallsResponse> {
    return this.withRetry(async () => {
      await this.rateLimit();
      try {
        const response = await this.client.post<GongExtensiveCallsResponse>("/v2/calls/extensive", params);
        return response.data;
      } catch (error) {
        this.handleError(error);
      }
    }, "getExtensiveCalls");
  }

  /**
   * Get call with all available data (convenience method)
   */
  async getCallById(callId: string, options: {
    includeTrackers?: boolean;
    includeTopics?: boolean;
    includeQuestions?: boolean;
    includeHighlights?: boolean;
  } = {}): Promise<GongExtensiveCallsResponse> {
    const {
      includeTrackers = true,
      includeTopics = true,
      includeQuestions = true,
      includeHighlights = true,
    } = options;

    return this.getExtensiveCalls({
      filter: { callIds: [callId] },
      contentSelector: {
        context: "Extended",
        exposedFields: {
          parties: true,
          content: {
            topics: includeTopics,
            trackers: includeTrackers,
            trackerOccurrences: includeTrackers,
            highlights: includeHighlights,
            keyPoints: true,
            callOutcome: true,
          },
          interaction: {
            interactionStats: true,
            speakers: true,
            questions: includeQuestions,
          },
          collaboration: {
            publicComments: true,
          },
        },
      },
    });
  }

  // ============================================================================
  // TRANSCRIPTS API
  // ============================================================================

  /**
   * Get transcripts for specified call IDs
   * POST /v2/calls/transcript
   */
  async getTranscripts(callIds: string[], cursor?: string): Promise<GongTranscriptsResponse> {
    return this.withRetry(async () => {
      await this.rateLimit();
      try {
        const response = await this.client.post<GongTranscriptsResponse>("/v2/calls/transcript", {
          filter: { callIds },
          ...(cursor && { cursor }),
        });
        return response.data;
      } catch (error) {
        this.handleError(error);
      }
    }, "getTranscripts");
  }

  /**
   * Get transcript for a single call as formatted text
   */
  async getTranscriptText(callId: string): Promise<string> {
    const response = await this.getTranscripts([callId]);
    const callTranscript = response.callTranscripts.find((t) => t.callId === callId);

    if (!callTranscript || !callTranscript.transcript) {
      return "";
    }

    const lines: string[] = [];
    for (const segment of callTranscript.transcript) {
      const speakerId = segment.speakerId || "Unknown";
      for (const sentence of segment.sentences) {
        if (sentence.text?.trim()) {
          lines.push(`Speaker ${speakerId}: ${sentence.text.trim()}`);
        }
      }
    }
    return lines.join("\n");
  }

  // ============================================================================
  // USERS API
  // ============================================================================

  /**
   * List all users in the workspace
   * GET /v2/users
   */
  async listUsers(params: {
    cursor?: string;
    includeAvatars?: boolean;
  } = {}): Promise<GongUsersResponse> {
    await this.rateLimit();
    try {
      const response = await this.client.get<GongUsersResponse>("/v2/users", { params });
      return response.data;
    } catch (error) {
      this.handleError(error);
    }
  }

  /**
   * List all users with automatic pagination
   */
  async listAllUsers(): Promise<GongUser[]> {
    const allUsers: GongUser[] = [];
    let cursor: string | undefined;

    do {
      const response = await this.listUsers({ cursor });
      allUsers.push(...response.users);
      cursor = response.records?.cursor;
    } while (cursor);

    return allUsers;
  }

  /**
   * Get a specific user by ID
   * GET /v2/users/{id}
   */
  async getUser(userId: string): Promise<GongUser | null> {
    // Gong doesn't have a direct get-by-id endpoint, so we list and filter
    const users = await this.listAllUsers();
    return users.find((u) => u.id === userId) || null;
  }

  /**
   * Get user stats/activity
   * POST /v2/stats/activity/aggregate
   * Note: Gong API uses fromDate/toDate (YYYY-MM-DD format), not ISO datetime
   */
  async getUserStats(params: {
    userIds: string[];
    fromDate: string;  // YYYY-MM-DD format
    toDate: string;    // YYYY-MM-DD format
  }): Promise<GongUserStats[]> {
    await this.rateLimit();
    try {
      const response = await this.client.post<{ peopleStats: GongUserStats[] }>(
        "/v2/stats/activity/aggregate",
        {
          filter: {
            fromDate: params.fromDate,
            toDate: params.toDate,
            userIds: params.userIds,
          },
        }
      );
      return response.data.peopleStats || [];
    } catch (error) {
      this.handleError(error);
    }
  }

  // ============================================================================
  // TRACKERS API
  // ============================================================================

  /**
   * Get all tracker definitions
   * GET /v2/settings/trackers
   * Requires scope: api:settings:trackers:read
   */
  async getTrackers(): Promise<GongTrackersResponse> {
    return this.withRetry(async () => {
      await this.rateLimit();
      try {
        const response = await this.client.get<GongTrackersResponse>("/v2/settings/trackers");

        // Debug logging to diagnose tracker issues
        console.log("[getTrackers] Raw API response status:", response.status);
        console.log("[getTrackers] Raw API response data:", JSON.stringify(response.data, null, 2));
        console.log("[getTrackers] Response data keys:", Object.keys(response.data || {}));

        // The response may contain 'keywordTrackers' instead of 'trackers' in some API versions
        const trackers = response.data?.trackers || response.data?.keywordTrackers || [];

        console.log("[getTrackers] Found trackers count:", Array.isArray(trackers) ? trackers.length : "not an array");

        // Ensure we always return a valid response structure
        return {
          requestId: response.data?.requestId,
          trackers: Array.isArray(trackers) ? trackers : [],
        };
      } catch (error) {
        // Log the full error for debugging
        console.error("[getTrackers] API error:", error);
        this.handleError(error);
      }
    }, "getTrackers");
  }

  // ============================================================================
  // SEARCH API
  // ============================================================================

  /**
   * Search calls using various criteria
   * This is a convenience method that combines listing and filtering
   */
  async searchCalls(params: {
    fromDateTime?: string;
    toDateTime?: string;
    primaryUserIds?: string[];
    participantEmails?: string[];
    trackerIds?: string[];
    minDuration?: number;
    maxDuration?: number;
    direction?: "Inbound" | "Outbound" | "Conference" | "Unknown";
    scope?: "Internal" | "External";
  }): Promise<GongExtensiveCallsResponse> {
    const filter: GongCallFilter = {};

    if (params.fromDateTime) filter.fromDateTime = params.fromDateTime;
    if (params.toDateTime) filter.toDateTime = params.toDateTime;
    if (params.primaryUserIds) filter.primaryUserIds = params.primaryUserIds;

    const response = await this.getExtensiveCalls({
      filter,
      contentSelector: {
        context: "Extended",
        exposedFields: {
          parties: true,
          content: {
            trackers: true,
            topics: true,
          },
          interaction: {
            interactionStats: true,
          },
        },
      },
    });

    // Apply client-side filters that Gong API doesn't support directly
    let filteredCalls = response.calls;

    if (params.minDuration) {
      filteredCalls = filteredCalls.filter((c) => (c.duration || 0) >= params.minDuration!);
    }
    if (params.maxDuration) {
      filteredCalls = filteredCalls.filter((c) => (c.duration || 0) <= params.maxDuration!);
    }
    if (params.direction) {
      filteredCalls = filteredCalls.filter((c) => c.direction === params.direction);
    }
    if (params.scope) {
      filteredCalls = filteredCalls.filter((c) => c.scope === params.scope);
    }
    if (params.participantEmails?.length) {
      const emails = params.participantEmails.map((e) => e.toLowerCase());
      filteredCalls = filteredCalls.filter((c) =>
        c.parties?.some((p) => p.emailAddress && emails.includes(p.emailAddress.toLowerCase()))
      );
    }
    if (params.trackerIds?.length) {
      filteredCalls = filteredCalls.filter((c) =>
        c.content?.trackers?.some((t) => {
          const tId = t.trackerId || t.id;
          return tId ? params.trackerIds!.includes(tId) : false;
        })
      );
    }

    return {
      ...response,
      calls: filteredCalls,
      records: {
        ...response.records,
        totalRecords: filteredCalls.length,
      },
    };
  }

  // ============================================================================
  // UTILITY METHODS
  // ============================================================================

  /**
   * Test API connection
   */
  async testConnection(): Promise<{ success: boolean; message: string; callCount?: number }> {
    try {
      const now = new Date();
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const response = await this.listCalls({
        fromDateTime: weekAgo.toISOString(),
        toDateTime: now.toISOString(),
      });

      return {
        success: true,
        message: `Connected successfully. Found ${response.calls.length} calls in the last 7 days.`,
        callCount: response.calls.length,
      };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }
}

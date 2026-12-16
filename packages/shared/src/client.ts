import { ERROR_CODE_FRIENDLY_MESSAGES, type ErrorCode, type ProblemDetails } from './errors.js';
import type {
  AchievementDto,
  ActivityDto,
  AppConfigResponse,
  AuthTokensResponse,
  AvatarUploadRequest,
  BatchPointsRequest,
  BeginCaptureRequest,
  BulkSyncActivitiesRequest,
  CaptureAttemptDto,
  CreateReport,
  FinishActivityRequest,
  ForgotPasswordRequest,
  HomeSummaryDto,
  LeaderboardQuery,
  LeaderboardResponseDto,
  LoginRequest,
  MapTerritoriesQuery,
  NearbyPlayerDto,
  NearbyPlayersQuery,
  NeonAuthLoginRequest,
  NotificationDto,
  OAuthLoginRequest,
  PublicUserSummary,
  RefreshRequest,
  RegisterDeviceToken,
  RegisterRequest,
  RenameTerritoryRequest,
  ResetPasswordRequest,
  StartActivityRequest,
  TerritoryEventDto,
  TerritoryFeatureCollection,
  TerritoryFeatureProperties,
  UpdateProfile,
  UpdateUserSettings,
  UserProfileResponse,
  UserSettings,
} from './schemas.js';

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly detail: string;
  readonly friendlyMessage: string;
  readonly requestId?: string;
  readonly errors?: Array<{ field: string; message: string }>;

  constructor(problem: ProblemDetails) {
    super(problem.detail || problem.title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.code = problem.code;
    this.detail = problem.detail;
    this.friendlyMessage =
      ERROR_CODE_FRIENDLY_MESSAGES[problem.code] ?? 'Something went wrong. Please retry.';
    this.requestId = problem.requestId;
    this.errors = problem.errors;
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  getAccessToken: () => string | null;
  onRefreshToken?: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

export interface Envelope<T> {
  data: T;
  meta?: {
    nextCursor?: string | null;
    hasMore?: boolean;
  };
}

export class PerimeterApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken: () => string | null;
  private readonly onRefreshToken?: () => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;
  private refreshInFlight: Promise<string | null> | null = null;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.getAccessToken = options.getAccessToken;
    this.onRefreshToken = options.onRefreshToken;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    retryOnUnauthorized = true,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }

    const token = this.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const fetchFn = this.fetchImpl;
    const response = await fetchFn(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (response.status === 401 && retryOnUnauthorized && this.onRefreshToken) {
      if (!this.refreshInFlight) {
        this.refreshInFlight = this.onRefreshToken().finally(() => {
          this.refreshInFlight = null;
        });
      }
      const nextToken = await this.refreshInFlight;
      if (nextToken) {
        return this.request<T>(path, init, false);
      }
    }

    if (!response.ok) {
      let problem: ProblemDetails;
      try {
        problem = (await response.json()) as ProblemDetails;
      } catch {
        problem = {
          type: 'about:blank',
          title: response.statusText || 'Request failed',
          status: response.status,
          detail: response.statusText || 'Unexpected server error',
          code: 'INTERNAL_ERROR',
        };
      }
      throw new ApiError(problem);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const body = (await response.json()) as Envelope<T> | T;
    if (body && typeof body === 'object' && 'data' in body) {
      return (body as Envelope<T>).data;
    }
    return body as T;
  }

  // System
  getConfig() {
    return this.request<AppConfigResponse>('/v1/config');
  }

  // Auth
  register(payload: RegisterRequest) {
    return this.request<AuthTokensResponse>('/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  login(payload: LoginRequest) {
    return this.request<AuthTokensResponse>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  refresh(payload: RefreshRequest) {
    return this.request<AuthTokensResponse>(
      '/v1/auth/refresh',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      false,
    );
  }

  logout(refreshToken: string) {
    return this.request<void>('/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
  }

  oauthGoogle(payload: OAuthLoginRequest) {
    return this.request<AuthTokensResponse>('/v1/auth/oauth/google', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  oauthApple(payload: OAuthLoginRequest) {
    return this.request<AuthTokensResponse>('/v1/auth/oauth/apple', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  oauthNeon(payload: NeonAuthLoginRequest) {
    return this.request<AuthTokensResponse>('/v1/auth/oauth/neon', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  forgotPassword(payload: ForgotPasswordRequest) {
    return this.request<{ sent: boolean }>('/v1/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  resetPassword(payload: ResetPasswordRequest) {
    return this.request<{ reset: boolean }>('/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // Users & Settings
  getMe() {
    return this.request<PublicUserSummary>('/v1/me');
  }

  updateMe(payload: UpdateProfile) {
    return this.request<PublicUserSummary>('/v1/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  requestAvatarUpload(payload: AvatarUploadRequest) {
    return this.request<{ uploadUrl: string; publicUrl: string; expiresAt: string }>(
      '/v1/me/avatar',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
  }

  getSettings() {
    return this.request<UserSettings>('/v1/me/settings');
  }

  updateSettings(payload: UpdateUserSettings) {
    return this.request<UserSettings>('/v1/me/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  exportAndDeleteAccount() {
    return this.request<{ exportData: Record<string, unknown>; deletedAt: string }>('/v1/me', {
      method: 'DELETE',
    });
  }

  getUserProfile(username: string) {
    return this.request<UserProfileResponse>(`/v1/users/${encodeURIComponent(username)}`);
  }

  searchUsers(q: string) {
    return this.request<PublicUserSummary[]>(`/v1/users/search?q=${encodeURIComponent(q)}`);
  }

  // Home
  getHome() {
    return this.request<HomeSummaryDto>('/v1/home');
  }

  // Activities
  startActivity(payload: StartActivityRequest) {
    return this.request<ActivityDto>('/v1/activities', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  appendActivityPoints(activityId: string, payload: BatchPointsRequest) {
    return this.request<{ acceptedSeqMax: number; distanceM: number; durationS: number }>(
      `/v1/activities/${activityId}/points`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  }

  pauseActivity(activityId: string) {
    return this.request<ActivityDto>(`/v1/activities/${activityId}/pause`, { method: 'POST' });
  }

  resumeActivity(activityId: string) {
    return this.request<ActivityDto>(`/v1/activities/${activityId}/resume`, { method: 'POST' });
  }

  finishActivity(activityId: string, payload: FinishActivityRequest = {}) {
    return this.request<ActivityDto>(`/v1/activities/${activityId}/finish`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  discardActivity(activityId: string) {
    return this.request<void>(`/v1/activities/${activityId}/discard`, { method: 'POST' });
  }

  syncOfflineActivities(payload: BulkSyncActivitiesRequest) {
    return this.request<
      Array<{
        clientActivityId: string;
        status: 'synced' | 'duplicate' | 'failed';
        activity?: ActivityDto;
        error?: string;
      }>
    >('/v1/activities/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  listActivities(cursor?: string, limit = 20) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    return this.request<ActivityDto[]>(`/v1/activities?${params.toString()}`);
  }

  getActivity(activityId: string) {
    return this.request<ActivityDto>(`/v1/activities/${activityId}`);
  }

  // Map
  getMapTerritories(query: MapTerritoriesQuery) {
    const params = new URLSearchParams({
      bbox: query.bbox,
      zoom: String(query.zoom),
    });
    return this.request<TerritoryFeatureCollection>(`/v1/map/territories?${params.toString()}`);
  }

  getNearbyPlayers(query: NearbyPlayersQuery) {
    const params = new URLSearchParams({
      lat: String(query.lat),
      lng: String(query.lng),
      radius: String(query.radius),
    });
    return this.request<NearbyPlayerDto[]>(`/v1/map/players/nearby?${params.toString()}`);
  }

  searchMap(q: string) {
    return this.request<{
      territories: TerritoryFeatureProperties[];
      players: PublicUserSummary[];
    }>(`/v1/map/search?q=${encodeURIComponent(q)}`);
  }

  // Territories
  listMyTerritories(status?: string) {
    const suffix = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request<TerritoryFeatureProperties[]>(`/v1/territories/mine${suffix}`);
  }

  getTerritory(territoryId: string) {
    return this.request<TerritoryFeatureProperties>(`/v1/territories/${territoryId}`);
  }

  renameTerritory(territoryId: string, payload: RenameTerritoryRequest) {
    return this.request<TerritoryFeatureProperties>(`/v1/territories/${territoryId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  getTerritoryHistory(territoryId: string) {
    return this.request<TerritoryEventDto[]>(`/v1/territories/${territoryId}/history`);
  }

  getTerritoryStats(territoryId: string) {
    return this.request<{
      areaM2: number;
      eventsCount: number;
      capturesDefended: number;
      ageDays: number;
    }>(`/v1/territories/${territoryId}/stats`);
  }

  // Captures
  getAvailableCaptures(activityId: string) {
    return this.request<CaptureAttemptDto[]>(
      `/v1/captures/available?activityId=${encodeURIComponent(activityId)}`,
    );
  }

  beginCapture(payload: BeginCaptureRequest) {
    return this.request<CaptureAttemptDto>('/v1/captures', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getCapture(captureId: string) {
    return this.request<CaptureAttemptDto>(`/v1/captures/${captureId}`);
  }

  abortCapture(captureId: string) {
    return this.request<CaptureAttemptDto>(`/v1/captures/${captureId}/abort`, {
      method: 'POST',
    });
  }

  // Leaderboard, Social, Achievements, Notifications, Safety
  getLeaderboard(query: Partial<LeaderboardQuery> = {}) {
    const params = new URLSearchParams();
    if (query.scope) params.set('scope', query.scope);
    if (query.period) params.set('period', query.period);
    if (query.category) params.set('category', query.category);
    if (query.lat !== undefined) params.set('lat', String(query.lat));
    if (query.lng !== undefined) params.set('lng', String(query.lng));
    if (query.limit !== undefined) params.set('limit', String(query.limit));
    return this.request<LeaderboardResponseDto>(`/v1/leaderboard?${params.toString()}`);
  }

  listFriends() {
    return this.request<{
      friends: PublicUserSummary[];
      incomingRequests: Array<{ id: string; user: PublicUserSummary; createdAt: string }>;
      outgoingRequests: Array<{ id: string; user: PublicUserSummary; createdAt: string }>;
    }>('/v1/friends');
  }

  sendFriendRequest(targetUserId: string) {
    return this.request<{ id: string; status: string }>('/v1/friends', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    });
  }

  acceptFriendRequest(friendshipId: string) {
    return this.request<{ id: string; status: string }>(`/v1/friends/${friendshipId}/accept`, {
      method: 'POST',
    });
  }

  removeFriend(friendshipId: string) {
    return this.request<void>(`/v1/friends/${friendshipId}`, { method: 'DELETE' });
  }

  getAchievements() {
    return this.request<AchievementDto[]>('/v1/achievements');
  }

  getNotifications() {
    return this.request<NotificationDto[]>('/v1/notifications');
  }

  markNotificationRead(notificationId: string) {
    return this.request<void>(`/v1/notifications/${notificationId}/read`, { method: 'POST' });
  }

  markAllNotificationsRead() {
    return this.request<void>('/v1/notifications/read-all', { method: 'POST' });
  }

  registerDeviceToken(payload: RegisterDeviceToken) {
    return this.request<{ id: string }>('/v1/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  createReport(payload: CreateReport) {
    return this.request<{ id: string; status: string }>('/v1/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  blockUser(userId: string) {
    return this.request<void>(`/v1/users/${userId}/block`, { method: 'POST' });
  }
}

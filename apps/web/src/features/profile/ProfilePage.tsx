import { ApiError } from '@perimeter/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Check,
  Flag,
  Lock,
  Pencil,
  Settings,
  Shield,
  ShieldAlert,
  Upload,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import {
  AchievementCard,
  ActivityCard,
  Avatar,
  Badge,
  Button,
  EmptyState,
  Modal,
  PlayerCard,
  Skeleton,
  StatCard,
  TerritoryCard,
} from '@/design-system';
import { formatArea, formatDistance } from '@/lib/formatters';
import { useAuthStore } from '@/features/auth/authStore';
import {
  MOCK_ACHIEVEMENTS,
  MOCK_ACTIVITIES,
  MOCK_ATUL_USER,
  MOCK_MY_TERRITORIES,
  MOCK_NEARBY_PLAYERS,
  MOCK_TERRITORY_FEATURES,
  MOCK_TERRITORY_META,
} from '@/mocks/mockWorld';

export function ProfilePage() {
  const { username } = useParams<{ username?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const viewer = useAuthStore((s) => s.user);
  const setViewerUser = useAuthStore((s) => s.setUser);
  const targetUsername = username ?? viewer?.username ?? 'atul_runner';
  const isOwnProfile = !username || username === viewer?.username;
  const [tab, setTab] = useState<'territories' | 'activities' | 'achievements'>('territories');

  const [editOpen, setEditOpen] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [friendSent, setFriendSent] = useState(false);

  const profileQuery = useQuery({
    queryKey: queryKeys.playerProfile(targetUsername),
    queryFn: async () => {
      if (USE_MOCKS) {
        const nearbyMatch = MOCK_NEARBY_PLAYERS.find((p) => p.username === targetUsername);
        const userObj = nearbyMatch
          ? {
              ...MOCK_ATUL_USER,
              id: nearbyMatch.id,
              username: nearbyMatch.username,
              displayName: nearbyMatch.displayName,
              level: nearbyMatch.level,
              xp: nearbyMatch.level * 520,
            }
          : { ...MOCK_ATUL_USER, username: targetUsername };

        const matchedTerritories = nearbyMatch
          ? MOCK_TERRITORY_FEATURES.filter((f) => f.properties.ownerUsername === targetUsername).map(
              (f) => f.properties,
            )
          : MOCK_MY_TERRITORIES;

        return {
          user: userObj,
          stats: {
            territoryAreaM2: nearbyMatch ? nearbyMatch.territoryAreaM2 : 12_840_000,
            distanceM: nearbyMatch ? 196_400 : 328_000,
            activitiesCount: nearbyMatch ? 24 : 46,
            capturesCount: nearbyMatch ? 9 : 18,
          },
          territories: matchedTerritories.length > 0 ? matchedTerritories : MOCK_MY_TERRITORIES.slice(0, 1),
          recentActivities: MOCK_ACTIVITIES.slice(0, 4),
          achievements: MOCK_ACHIEVEMENTS,
          friends: MOCK_NEARBY_PLAYERS.slice(0, 3).map((p) => ({
            id: p.id,
            username: p.username,
            displayName: p.displayName,
            avatarUrl: p.avatarUrl,
            level: p.level,
            xp: p.level * 400,
            streakDays: 3,
          })),
          visibilityRestricted: false,
        };
      }
      return apiClient.getUserProfile(targetUsername);
    },
  });

  const friendsQuery = useQuery({
    queryKey: queryKeys.friends,
    enabled: !USE_MOCKS,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    queryFn: () => apiClient.listFriends(),
  });

  const friendMutation = useMutation({
    mutationFn: (targetUserId: string) => apiClient.sendFriendRequest(targetUserId),
    onSuccess: () => {
      setFriendSent(true);
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      void queryClient.invalidateQueries({ queryKey: queryKeys.playerProfile(targetUsername) });
    },
  });

  const acceptFriendMutation = useMutation({
    mutationFn: (friendshipId: string) => apiClient.acceptFriendRequest(friendshipId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      void queryClient.invalidateQueries({ queryKey: queryKeys.playerProfile(targetUsername) });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const removeFriendMutation = useMutation({
    mutationFn: (friendshipId: string) => apiClient.removeFriend(friendshipId),
    onSuccess: () => {
      setFriendSent(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      void queryClient.invalidateQueries({ queryKey: queryKeys.playerProfile(targetUsername) });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const blockMutation = useMutation({
    mutationFn: (targetUserId: string) => apiClient.blockUser(targetUserId),
    onSuccess: () => navigate('/home'),
  });

  const reportMutation = useMutation({
    mutationFn: (vars: { targetUserId: string; reason: string }) => apiClient.createReport(vars),
    onSuccess: () => {
      setReportSent(true);
      setReportReason('');
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: (payload: { displayName?: string; username?: string }) =>
      apiClient.updateMe(payload),
    onSuccess: (updatedUser) => {
      setViewerUser(updatedUser);
      setEditOpen(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.playerProfile(targetUsername) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      if (updatedUser.username !== targetUsername) {
        navigate(`/profile/${updatedUser.username}`, { replace: true });
      }
    },
    onError: (err) => {
      setEditError(err instanceof ApiError ? err.friendlyMessage || err.detail : 'Update failed.');
    },
  });

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || USE_MOCKS) return;
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;
    if (!allowedTypes.includes(file.type as (typeof allowedTypes)[number])) {
      setEditError('Please choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setEditError('Avatar image must be under 5 MB.');
      return;
    }

    setEditError(null);
    setUploadingAvatar(true);
    try {
      const signed = await apiClient.requestAvatarUpload({
        contentType: file.type as (typeof allowedTypes)[number],
        sizeBytes: file.size,
      });
      const uploadRes = await fetch(signed.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!uploadRes.ok) {
        throw new Error('Failed to upload image to storage.');
      }
      const me = await apiClient.getMe();
      setViewerUser(me);
      void queryClient.invalidateQueries({ queryKey: queryKeys.playerProfile(targetUsername) });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Avatar upload failed.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  if (profileQuery.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (profileQuery.isError || !profileQuery.data) {
    return (
      <div className="p-4">
        <EmptyState
          icon={<ShieldAlert className="h-6 w-6" />}
          title="Profile unavailable"
          description="This player does not exist or has restricted access."
          actionLabel="Back to Home"
          onAction={() => navigate('/home')}
        />
      </div>
    );
  }

  const { user, stats, territories, recentActivities, achievements, friends, visibilityRestricted } =
    profileQuery.data;

  const displayedFriends = isOwnProfile && !USE_MOCKS
    ? (friendsQuery.data?.friends ?? friends ?? [])
    : (friends ?? []);
  const incomingRequests = isOwnProfile && !USE_MOCKS ? (friendsQuery.data?.incomingRequests ?? []) : [];
  const outgoingRequests = isOwnProfile && !USE_MOCKS ? (friendsQuery.data?.outgoingRequests ?? []) : [];

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-strong bg-bg-surface p-6 shadow-card">
        <div className="flex items-center gap-4">
          <Avatar src={user.avatarUrl} name={user.displayName} size="xl" online />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold">{user.displayName}</h1>
              <Badge tone="player">Lv {user.level}</Badge>
            </div>
            <p className="text-sm text-text-muted">@{user.username}</p>
            {!visibilityRestricted && (
              <p className="mt-1 font-mono text-xs text-territory-captured">
                {user.xp.toLocaleString()} XP · {user.streakDays}d streak
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {isOwnProfile ? (
            <>
              {!USE_MOCKS && (
                <Button
                  variant="secondary"
                  leftIcon={<Pencil className="h-4 w-4" />}
                  onClick={() => {
                    setEditDisplayName(user.displayName);
                    setEditUsername(user.username);
                    setEditError(null);
                    setEditOpen(true);
                  }}
                >
                  Edit Profile
                </Button>
              )}
              <Button
                variant="secondary"
                leftIcon={<Users className="h-4 w-4" />}
                onClick={() =>
                  document.getElementById('profile-friends')?.scrollIntoView({ behavior: 'smooth' })
                }
              >
                Friends ({displayedFriends.length})
              </Button>
              <Link to="/territories">
                <Button variant="secondary" leftIcon={<Shield className="h-4 w-4" />}>
                  My Territories
                </Button>
              </Link>
              <Link to="/achievements">
                <Button variant="secondary" leftIcon={<Award className="h-4 w-4" />}>
                  Achievements
                </Button>
              </Link>
              <Link to="/settings">
                <Button variant="ghost" leftIcon={<Settings className="h-4 w-4" />}>
                  Settings
                </Button>
              </Link>
            </>
          ) : (() => {
            const isFriend = Boolean(
              friendsQuery.data?.friends.some((f) => f.id === user.id),
            );
            const incomingReq = friendsQuery.data?.incomingRequests.find(
              (r) => r.user.id === user.id,
            );
            const outgoingReq = friendsQuery.data?.outgoingRequests.find(
              (r) => r.user.id === user.id,
            );

            return (
              <>
                {isFriend ? (
                  <>
                    <Button
                      variant="secondary"
                      disabled
                      leftIcon={<UserCheck className="h-4 w-4 text-territory-player" />}
                    >
                      Friends
                    </Button>
                    {!USE_MOCKS && (
                      <Button
                        variant="secondary"
                        loading={removeFriendMutation.isPending}
                        leftIcon={<UserMinus className="h-4 w-4 text-territory-attack" />}
                        onClick={() => removeFriendMutation.mutate(user.id)}
                      >
                        Remove Friend
                      </Button>
                    )}
                  </>
                ) : incomingReq ? (
                  <Button
                    variant="primary"
                    loading={acceptFriendMutation.isPending}
                    leftIcon={<Check className="h-4 w-4" />}
                    onClick={() => !USE_MOCKS && acceptFriendMutation.mutate(incomingReq.id)}
                  >
                    Accept Request
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    disabled={friendSent || Boolean(outgoingReq)}
                    loading={friendMutation.isPending}
                    leftIcon={<UserPlus className="h-4 w-4" />}
                    onClick={() => !USE_MOCKS && friendMutation.mutate(user.id)}
                  >
                    {friendSent || outgoingReq ? 'Request Sent' : 'Add Friend'}
                  </Button>
                )}
                {!USE_MOCKS && (
                  <Button
                    variant="secondary"
                    leftIcon={<Flag className="h-4 w-4" />}
                    onClick={() => {
                      setReportSent(false);
                      setReportOpen(true);
                    }}
                  >
                    Report
                  </Button>
                )}
                <Button
                  variant="danger"
                  loading={blockMutation.isPending}
                  onClick={() => !USE_MOCKS && blockMutation.mutate(user.id)}
                >
                  Block
                </Button>
              </>
            );
          })()}
        </div>
      </div>

      {visibilityRestricted ? (
        <EmptyState
          icon={<Lock className="h-6 w-6" />}
          title="Private Profile"
          description="This player restricts their territory and activity details."
        />
      ) : (
        <>
          {stats && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard label="Territory" value={formatArea(stats.territoryAreaM2)} />
              <StatCard label="Distance" value={formatDistance(stats.distanceM)} />
              <StatCard label="Captures" value={String(stats.capturesCount)} />
              <StatCard label="Activities" value={String(stats.activitiesCount)} />
            </div>
          )}

          {/* Profile Tabs (§24: Territory Map, Activity History, Achievements) */}
          <div className="flex flex-wrap gap-2 border-b border-border-subtle pb-3">
            {(
              [
                { id: 'territories', label: 'Territory Map' },
                { id: 'activities', label: 'Activity History' },
                { id: 'achievements', label: 'Achievements' },
              ] as const
            ).map((t) => (
              <Button
                key={t.id}
                size="sm"
                variant={tab === t.id ? 'primary' : 'ghost'}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </Button>
            ))}
          </div>

          {tab === 'territories' && (
            <section className="space-y-3">
              {territories.length === 0 ? (
                <EmptyState
                  icon={<Shield className="h-6 w-6" />}
                  title="No visible territories"
                  description="Territories are hidden by privacy settings or none have been claimed yet."
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {territories.map((t) => {
                    const feature = USE_MOCKS
                      ? MOCK_TERRITORY_FEATURES.find((f) => f.id === t.id)
                      : undefined;
                    const meta = USE_MOCKS ? MOCK_TERRITORY_META[t.id] : undefined;
                    return (
                      <TerritoryCard
                        key={t.id}
                        territory={t}
                        geometry={t.geometry ?? feature?.geometry}
                        weeklyDeltaPct={meta?.weeklyGrowthPct}
                        onSelect={() => navigate(`/territories/${t.id}/history`)}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {tab === 'activities' && (
            <section className="space-y-3">
              {recentActivities.length === 0 ? (
                <EmptyState
                  icon={<Shield className="h-6 w-6" />}
                  title="No visible activities"
                  description="Completed runs, walks, and rides appear here when shared."
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {recentActivities.map((act) => (
                    <ActivityCard
                      key={act.id}
                      activity={act}
                      onSelect={() =>
                        navigate(`/activity/result/${act.id}`, { state: { activity: act } })
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === 'achievements' && (
            <section className="space-y-3">
              {achievements.length === 0 ? (
                <EmptyState
                  icon={<Award className="h-6 w-6" />}
                  title="No achievements unlocked yet"
                  description="Complete activities and capture territories to unlock badges."
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {achievements.map((ach) => (
                    <AchievementCard key={ach.id} achievement={ach} />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Dedicated Friends Section */}
          <section
            id="profile-friends"
            className="space-y-4 rounded-2xl border border-border-subtle bg-bg-surface p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-territory-player" aria-hidden="true" />
                <h2 className="text-lg font-bold">Friends</h2>
                <Badge tone="neutral">{displayedFriends.length}</Badge>
              </div>
              {isOwnProfile && (
                <Link to="/players">
                  <Button size="sm" variant="secondary" leftIcon={<UserPlus className="h-4 w-4" />}>
                    Find Players
                  </Button>
                </Link>
              )}
            </div>

            {isOwnProfile && incomingRequests.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-label">Incoming Friend Requests</h3>
                <div className="grid gap-2.5 md:grid-cols-2">
                  {incomingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-territory-captured/40 bg-bg-elevated p-3"
                    >
                      <button
                        type="button"
                        onClick={() => navigate(`/profile/${req.user.username}`)}
                        className="flex min-w-0 items-center gap-3 text-left"
                      >
                        <Avatar src={req.user.avatarUrl} name={req.user.displayName} size="md" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{req.user.displayName}</p>
                          <p className="truncate text-xs text-text-muted">@{req.user.username}</p>
                        </div>
                      </button>
                      <div className="flex shrink-0 gap-1.5">
                        <Button
                          size="sm"
                          variant="primary"
                          loading={
                            acceptFriendMutation.isPending &&
                            acceptFriendMutation.variables === req.id
                          }
                          aria-label={`Accept ${req.user.displayName}`}
                          onClick={() => acceptFriendMutation.mutate(req.id)}
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={
                            removeFriendMutation.isPending &&
                            removeFriendMutation.variables === req.id
                          }
                          aria-label={`Decline ${req.user.displayName}`}
                          onClick={() => removeFriendMutation.mutate(req.id)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isOwnProfile && outgoingRequests.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-label">Sent Requests</h3>
                <div className="grid gap-2.5 md:grid-cols-2">
                  {outgoingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-elevated p-3"
                    >
                      <button
                        type="button"
                        onClick={() => navigate(`/profile/${req.user.username}`)}
                        className="flex min-w-0 items-center gap-3 text-left"
                      >
                        <Avatar src={req.user.avatarUrl} name={req.user.displayName} size="md" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{req.user.displayName}</p>
                          <p className="truncate text-xs text-text-muted">@{req.user.username}</p>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge tone="neutral">Pending</Badge>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={
                            removeFriendMutation.isPending &&
                            removeFriendMutation.variables === req.id
                          }
                          onClick={() => removeFriendMutation.mutate(req.id)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {displayedFriends.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="No friends yet"
                description={
                  isOwnProfile
                    ? 'Accept friend requests or find runners on the Players page to grow your squad.'
                    : `${user.displayName} has not added any friends yet.`
                }
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {displayedFriends.map((f) => (
                  <PlayerCard
                    key={f.id}
                    player={f}
                    onSelect={() => navigate(`/profile/${f.username}`)}
                    action={
                      isOwnProfile && !USE_MOCKS ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-text-muted hover:text-territory-attack"
                          loading={
                            removeFriendMutation.isPending && removeFriendMutation.variables === f.id
                          }
                          aria-label={`Remove ${f.displayName}`}
                          leftIcon={<UserMinus className="h-4 w-4" />}
                          onClick={() => removeFriendMutation.mutate(f.id)}
                        >
                          Remove
                        </Button>
                      ) : undefined
                    }
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <Modal
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit Profile"
        description="Update your callsign, display name, or avatar image."
      >
        <div className="space-y-4">
          {editError && (
            <p className="text-xs text-territory-attack" role="alert">
              {editError}
            </p>
          )}

          <div>
            <label className="block text-xs font-medium text-text-secondary">Avatar Image</label>
            <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 rounded-md border border-border-strong bg-bg-elevated px-3 py-2 text-xs font-medium hover:bg-bg-surface">
              <Upload className="h-4 w-4 text-territory-player" />
              <span>{uploadingAvatar ? 'Uploading...' : 'Upload PNG / JPEG / WebP'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploadingAvatar}
                onChange={(e) => void handleAvatarSelected(e)}
                className="sr-only"
              />
            </label>
          </div>

          <div>
            <label htmlFor="edit-display-name" className="block text-xs font-medium text-text-secondary">
              Display Name
            </label>
            <input
              id="edit-display-name"
              type="text"
              value={editDisplayName}
              onChange={(e) => setEditDisplayName(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="edit-username" className="block text-xs font-medium text-text-secondary">
              Username
            </label>
            <input
              id="edit-username"
              type="text"
              value={editUsername}
              onChange={(e) => setEditUsername(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={updateProfileMutation.isPending}
              onClick={() =>
                updateProfileMutation.mutate({
                  displayName: editDisplayName.trim() || undefined,
                  username: editUsername.trim() || undefined,
                })
              }
            >
              Save Changes
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={reportOpen}
        onOpenChange={setReportOpen}
        title={`Report @${user.username}`}
        description="Flag suspicious GPS spoofing or abusive behavior."
      >
        {reportSent ? (
          <div className="space-y-4">
            <p className="text-sm text-territory-player">
              Report submitted. Our safety team will review this account.
            </p>
            <Button variant="primary" className="w-full" onClick={() => setReportOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <textarea
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe the issue (min 5 characters)..."
              className="w-full rounded-md border border-border-strong bg-bg-elevated p-3 text-sm text-text-primary placeholder:text-text-muted"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setReportOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={reportReason.trim().length < 5}
                loading={reportMutation.isPending}
                onClick={() =>
                  reportMutation.mutate({
                    targetUserId: user.id,
                    reason: reportReason.trim(),
                  })
                }
              >
                Submit Report
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

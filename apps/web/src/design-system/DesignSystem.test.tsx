import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Compass } from 'lucide-react';
import {
  ActivityMetric,
  Button,
  CaptureProgress,
  CircularProgress,
  EmptyState,
  NotificationItem,
  PlayerCard,
  ProgressBar,
  StatCard,
  StatusIndicator,
  TerritoryCard,
  TerritoryMiniMap,
} from './index';

describe('Design System primitives', () => {
  it('renders Button loading and disabled states cleanly', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const btn = screen.getByRole('button', { name: /save/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
  });

  it('renders StatCard skeleton when loading', () => {
    render(<StatCard label="Area" value="12.84 km²" loading />);
    expect(screen.getAllByRole('status', { name: /loading content/i })).toHaveLength(2);
  });

  it('renders TerritoryCard and fires onSelect', () => {
    const onSelect = vi.fn();
    render(
      <TerritoryCard
        territory={{
          id: 't1',
          ownerId: 'u1',
          ownerUsername: 'atul_runner',
          ownerDisplayName: 'Atul',
          name: 'Neemrana Fort Perimeter',
          areaM2: 12_840_000,
          status: 'under_attack',
          ownershipClass: 'under_attack',
          protectedUntil: null,
          lastExpandedAt: '2026-12-01T10:00:00.000Z',
          labelVisible: true,
          centroid: [76.382, 27.991],
        }}
        onSelect={onSelect}
      />,
    );
    expect(screen.getByText('Neemrana Fort Perimeter')).toBeInTheDocument();
    expect(screen.getByText('Under Attack')).toBeInTheDocument();
    expect(screen.getByText('12.84 km²')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('renders StatusIndicator and EmptyState action', () => {
    const onAction = vi.fn();
    render(
      <>
        <StatusIndicator status="syncing" />
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="No data"
          description="Nothing here yet"
          actionLabel="Retry"
          onAction={onAction}
        />
      </>,
    );
    expect(screen.getByText('Syncing')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('renders ProgressBar, CircularProgress, CaptureProgress, ActivityMetric, and TerritoryMiniMap', () => {
    render(
      <>
        <ProgressBar value={40} max={100} label="XP" valueLabel="40 / 100" />
        <CircularProgress value={75} max={100} label="Goal" />
        <CaptureProgress
          territoryName="Midtown Runners"
          state="in_progress"
          progressPct={78}
          capturedAreaM2={6_200_000}
          targetAreaM2={8_000_000}
        />
        <ActivityMetric label="Distance" value="6.42" unit="km" />
        <TerritoryMiniMap label="Sector thumbnail" />
      </>,
    );
    expect(screen.getByText('Midtown Runners')).toBeInTheDocument();
    expect(screen.getByText('IN PROGRESS')).toBeInTheDocument();
    expect(screen.getByText('78%')).toBeInTheDocument();
    expect(screen.getByText('6.42')).toBeInTheDocument();
    expect(screen.getByLabelText('Sector thumbnail')).toBeInTheDocument();
  });

  it('renders NotificationItem with independent action buttons', () => {
    const onMarkRead = vi.fn();
    const onAccept = vi.fn();
    render(
      <NotificationItem
        notification={{
          id: 'n1',
          type: 'friend_request',
          title: 'New Friend Request',
          body: '@izlaan4_d9f7 sent you a friend request.',
          data: { friendshipId: 'f1', kind: 'incoming_request' },
          readAt: null,
          createdAt: '2026-12-16T10:00:00.000Z',
        }}
        onMarkRead={onMarkRead}
        actions={
          <Button size="sm" onClick={onAccept}>
            Accept Request
          </Button>
        }
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /accept request/i }));
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onMarkRead).not.toHaveBeenCalled();
  });

  it('renders PlayerCard with independent Remove action button', () => {
    const onSelect = vi.fn();
    const onRemove = vi.fn();
    render(
      <PlayerCard
        player={{
          id: 'u2',
          username: 'izlaan4_d9f7',
          displayName: 'Izlaan',
          avatarUrl: null,
          level: 1,
          xp: 0,
          streakDays: 0,
        }}
        onSelect={onSelect}
        action={
          <Button size="sm" onClick={onRemove}>
            Remove
          </Button>
        }
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

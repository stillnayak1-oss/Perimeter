import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Compass } from 'lucide-react';
import {
  Button,
  EmptyState,
  StatCard,
  StatusIndicator,
  TerritoryCard,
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
          name: 'Cubbon Perimeter',
          areaM2: 12_840_000,
          status: 'under_attack',
          ownershipClass: 'under_attack',
          protectedUntil: null,
          lastExpandedAt: '2026-12-01T10:00:00.000Z',
          labelVisible: true,
          centroid: [77.59, 12.97],
        }}
        onSelect={onSelect}
      />,
    );
    expect(screen.getByText('Cubbon Perimeter')).toBeInTheDocument();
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
});

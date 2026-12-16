import { Compass, Shield } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  StatCard,
  StatusIndicator,
  TerritoryCard,
} from './index';

const meta = {
  title: 'Design System/Overview',
};

export default meta;

export const AllStates = {
  render: () => (
    <div className="space-y-6 bg-bg-canvas p-6 text-text-primary">
      <div className="flex flex-wrap gap-3">
        <Button variant="primary">Primary Action</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="capture">Capture Zone</Button>
        <Button variant="danger">Abort</Button>
        <Button loading>Syncing</Button>
        <Button disabled>Disabled</Button>
        <IconButton label="Locate" icon={<Compass className="h-5 w-5" />} active />
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge tone="player">Own Territory</Badge>
        <Badge tone="opponent">Opponent</Badge>
        <Badge tone="attack">Under Attack</Badge>
        <Badge tone="capturing">Capturing</Badge>
        <Badge tone="captured">Captured</Badge>
        <Badge tone="protected" icon={<Shield className="h-3 w-3" />}>
          Protected
        </Badge>
      </div>

      <div className="flex flex-wrap gap-2">
        <StatusIndicator status="gps_good" />
        <StatusIndicator status="gps_weak" />
        <StatusIndicator status="offline" />
        <StatusIndicator status="syncing" />
        <StatusIndicator status="synced" />
      </div>

      <div className="grid max-w-3xl grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard label="Total Territory" value="12.84 km²" delta="+0.42 km² this week" deltaTone="positive" />
        <StatCard label="Loading Stat" value="..." loading />
        <TerritoryCard
          territory={{
            id: 't1',
            ownerId: 'u1',
            ownerUsername: 'atul_runner',
            ownerDisplayName: 'Atul',
            name: 'Neemrana Fort Core',
            areaM2: 4_820_000,
            status: 'active',
            ownershipClass: 'own',
            protectedUntil: null,
            lastExpandedAt: new Date().toISOString(),
            labelVisible: true,
            centroid: [76.382, 27.991],
          }}
        />
      </div>

      <EmptyState
        icon={<Compass className="h-6 w-6" />}
        title="No territories captured yet"
        description="Start an outdoor run or ride to claim your first perimeter."
        actionLabel="Start Activity"
        onAction={() => {}}
      />
    </div>
  ),
};

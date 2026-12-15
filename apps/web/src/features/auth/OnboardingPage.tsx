import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Compass, Shield, Swords, ChevronRight } from 'lucide-react';
import { Button } from '@/design-system';
import { useAuthStore } from './authStore';

const SLIDES = [
  {
    title: 'Move to Claim Territory',
    description:
      'Run, walk, or ride a closed GPS loop. The server verifies your route in PostGIS and turns enclosed blocks into your perimeter.',
    icon: Compass,
  },
  {
    title: 'Capture Rival Borders',
    description:
      'Cross into unprotected opponent sectors to trigger live capture progress. Hold your loop until capture completes.',
    icon: Swords,
  },
  {
    title: 'Privacy by Design',
    description:
      'Start and end points are automatically trimmed by 200 m on public routes, and live player positions are always coarsened.',
    icon: Shield,
  },
];

export function OnboardingPage() {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);

  const current = SLIDES[step]!;
  const Icon = current.icon;
  const isLast = step === SLIDES.length - 1;

  const finish = () => {
    completeOnboarding();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-between bg-bg-canvas px-6 py-10 text-text-primary">
      <div className="flex w-full max-w-md items-center justify-between">
        <span className="font-mono text-xs font-bold tracking-widest text-territory-player">
          PERIMETER // BRIEFING
        </span>
        <Button variant="ghost" size="sm" onClick={finish}>
          Skip
        </Button>
      </div>

      <div className="w-full max-w-md rounded-xl border border-border-strong bg-bg-surface p-8 text-center shadow-floating">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-territory-player/15 text-territory-player">
          <Icon className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="mt-6 text-2xl font-bold">{current.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-text-secondary">{current.description}</p>

        <div className="mt-6 flex justify-center gap-2" aria-label="Onboarding progress">
          {SLIDES.map((s, idx) => (
            <span
              key={s.title}
              className={`h-2 rounded-full transition-all ${
                idx === step ? 'w-8 bg-territory-player' : 'w-2 bg-slate-700'
              }`}
            />
          ))}
        </div>
      </div>

      <div className="w-full max-w-md">
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          rightIcon={<ChevronRight className="h-4 w-4" />}
          onClick={() => (isLast ? finish() : setStep((s) => s + 1))}
        >
          {isLast ? 'Enter Perimeter' : 'Next'}
        </Button>
      </div>
    </div>
  );
}

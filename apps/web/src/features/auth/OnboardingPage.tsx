import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/design-system';
import { useAuthStore } from './authStore';

interface OnboardingSlide {
  key: 'move' | 'claim' | 'compete' | 'conquer';
  eyebrow: string;
  title: string;
  description: string;
}

const SLIDES: OnboardingSlide[] = [
  {
    key: 'move',
    eyebrow: '01 · MOVE',
    title: 'Move through the real world.',
    description:
      'Run, walk, or ride across your city streets. Every stride traces a live GPS path across the grid.',
  },
  {
    key: 'claim',
    eyebrow: '02 · CLAIM',
    title: 'Turn your movement into territory.',
    description:
      'Close your route loop to transform streets and parks into your claimed territory polygon.',
  },
  {
    key: 'compete',
    eyebrow: '03 · COMPETE',
    title: 'Challenge players around you.',
    description:
      'Discover rival zones nearby, defend your borders, and climb local and global leaderboards.',
  },
  {
    key: 'conquer',
    eyebrow: '04 · CONQUER',
    title: 'Explore. Capture. Expand.',
    description:
      'Cross into contested opponent zones to trigger live capture progress and flip ownership.',
  },
];

function SlideVisual({ stepKey }: { stepKey: OnboardingSlide['key'] }) {
  return (
    <div className="mx-auto flex h-44 w-full max-w-[260px] items-center justify-center rounded-xl border border-border-subtle bg-bg-canvas p-3">
      <svg viewBox="0 0 220 140" className="h-full w-full" aria-hidden="true">
        <defs>
          <pattern id="onb-grid" width="22" height="22" patternUnits="userSpaceOnUse">
            <path
              d="M 22 0 L 0 0 0 22"
              fill="none"
              stroke="rgba(148,163,184,0.1)"
              strokeWidth="0.8"
            />
          </pattern>
        </defs>
        <rect width="220" height="140" fill="url(#onb-grid)" rx="8" />

        {stepKey === 'move' && (
          <>
            <motion.path
              d="M28 106 Q68 92 88 64 T144 46 T190 28"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="4"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
            />
            <circle cx="190" cy="28" r="11" fill="rgba(16,185,129,0.28)" />
            <circle cx="190" cy="28" r="5.5" fill="#10b981" stroke="#f8fafc" strokeWidth="2" />
          </>
        )}

        {stepKey === 'claim' && (
          <>
            <motion.path
              d="M44 36 L142 24 L178 78 L120 116 L38 94 Z"
              fill="rgba(16,185,129,0.26)"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.35 }}
            />
            <motion.path
              d="M44 36 L142 24 L178 78 L120 116 L38 94 Z"
              fill="none"
              stroke="#10b981"
              strokeWidth="3.5"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.8, ease: 'easeInOut' }}
            />
          </>
        )}

        {stepKey === 'compete' && (
          <>
            <path
              d="M22 30 L96 22 L104 82 L32 94 Z"
              fill="rgba(16,185,129,0.26)"
              stroke="#10b981"
              strokeWidth="2.5"
            />
            <path
              d="M108 26 L192 34 L184 96 L112 84 Z"
              fill="rgba(249,115,22,0.24)"
              stroke="#f97316"
              strokeWidth="2.5"
              strokeDasharray="5 3"
            />
            <path
              d="M60 96 L154 90 L166 128 L52 126 Z"
              fill="rgba(96,165,250,0.22)"
              stroke="#60a5fa"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <circle cx="148" cy="60" r="6" fill="#f97316" stroke="#090d16" strokeWidth="2" />
            <circle cx="64" cy="58" r="6" fill="#34d399" stroke="#f8fafc" strokeWidth="2" />
          </>
        )}

        {stepKey === 'conquer' && (
          <>
            <motion.path
              d="M42 28 L168 24 L182 98 L54 114 Z"
              initial={{ fill: 'rgba(249,115,22,0.26)', stroke: '#f97316' }}
              animate={{ fill: 'rgba(34,211,238,0.28)', stroke: '#22d3ee' }}
              transition={{ duration: 0.8, ease: 'easeInOut' }}
              strokeWidth="3"
            />
            <motion.path
              d="M58 92 L92 42 L152 48 L142 96"
              fill="none"
              stroke="#10b981"
              strokeWidth="3.5"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.7 }}
            />
          </>
        )}
      </svg>
    </div>
  );
}

export function OnboardingPage() {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);

  const current = SLIDES[step]!;
  const isLast = step === SLIDES.length - 1;

  const finish = () => {
    completeOnboarding();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-between bg-bg-canvas px-6 py-8 text-text-primary">
      <div className="flex w-full max-w-md items-center justify-between">
        <span className="font-mono text-xs font-bold tracking-widest text-territory-player">
          PERIMETER
        </span>
        <Button variant="ghost" size="sm" onClick={finish}>
          Skip
        </Button>
      </div>

      <div className="w-full max-w-md rounded-2xl border border-border-strong bg-bg-surface p-6 text-center shadow-floating sm:p-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={current.key}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22 }}
          >
            <SlideVisual stepKey={current.key} />

            <p className="mt-5 font-mono text-[11px] font-semibold uppercase tracking-widest text-territory-player">
              {current.eyebrow}
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">{current.title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary">
              {current.description}
            </p>
          </motion.div>
        </AnimatePresence>

        <div className="mt-6 flex justify-center gap-2" aria-label="Onboarding progress">
          {SLIDES.map((s, idx) => (
            <button
              key={s.key}
              type="button"
              aria-label={`Go to step ${idx + 1}: ${s.eyebrow}`}
              onClick={() => setStep(idx)}
              className={`h-2 rounded-full transition-all duration-micro ${
                idx === step ? 'w-8 bg-territory-player' : 'w-2 bg-slate-700 hover:bg-slate-600'
              }`}
            />
          ))}
        </div>
      </div>

      <div className="flex w-full max-w-md gap-3">
        {step > 0 && (
          <Button variant="secondary" size="lg" onClick={() => setStep((s) => s - 1)}>
            Back
          </Button>
        )}
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          rightIcon={<ChevronRight className="h-4 w-4" />}
          onClick={() => (isLast ? finish() : setStep((s) => s + 1))}
        >
          {isLast ? 'Get Started' : 'Continue'}
        </Button>
      </div>
    </div>
  );
}

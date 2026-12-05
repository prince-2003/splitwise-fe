import { useCallback, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BrandLogo } from "@/ui/BrandLogo";
import { Card } from "@/ui/Card";
import { CurrencyText } from "@/ui/CurrencyText";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { EASE_TACTILE } from "@/ui/motion";

export interface OnboardingCarouselProps {
  onComplete: () => void;
}

interface SlideSpec {
  id: string;
  title: string;
  description: string;
  renderSpecimen: () => ReactNode;
}

const SLIDES: SlideSpec[] = [
  {
    id: "ledger",
    title: "Every shared bill, crystal clear",
    description:
      "Log rent, dinners, or trips once — everyone's share updates instantly.",
    renderSpecimen: () => (
      <Card variant="elevated" padding="none" className="w-full overflow-hidden">
        <div className="px-4 py-3 border-b border-warm-stone bg-alabaster flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-caption font-semibold uppercase tracking-wider text-light-on-surface-muted block">
              Ledger Specimen
            </span>
            <p className="text-title-md font-semibold text-obsidian truncate tabular-mono">
              Sunday House Dinner · ₹1,800
            </p>
          </div>
          <span className="text-label-sm font-medium text-light-on-surface-muted shrink-0">
            Split 3 ways
          </span>
        </div>

        <div className="px-4 py-3 divide-y divide-warm-stone bg-light-surface-card">
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
            <span className="text-obsidian font-semibold">You</span>
            <CurrencyText
              amount={1200}
              showSign
              semantic
              className="text-mono-md font-semibold"
            />
          </div>
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
            <span className="text-obsidian font-medium">Meera</span>
            <CurrencyText
              amount={-600}
              showSign
              semantic
              className="text-mono-md font-semibold"
            />
          </div>
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
            <span className="text-obsidian font-medium">Arjun</span>
            <CurrencyText
              amount={-600}
              showSign
              semantic
              className="text-mono-md font-semibold"
            />
          </div>
        </div>
      </Card>
    ),
  },
  {
    id: "simplify",
    title: "Fewer payments when you settle up",
    description:
      "Splitr collapses tangled group IOUs into the fewest transfers possible.",
    renderSpecimen: () => (
      <Card variant="elevated" padding="none" className="w-full overflow-hidden">
        <div className="px-4 py-3 border-b border-warm-stone bg-alabaster flex items-center justify-between gap-3">
          <span className="text-caption font-semibold uppercase tracking-wider text-light-on-surface-muted">
            3 group bills
          </span>
          <span className="inline-flex items-center gap-1 text-label-sm font-medium text-light-on-surface-muted tabular-mono">
            Cab · Groceries · Dinner
          </span>
        </div>

        <div className="px-4 py-3 space-y-2 bg-light-surface-card text-body-sm">
          <div className="flex items-center justify-between text-light-on-surface-muted">
            <span>Arjun → Meera</span>
            <CurrencyText amount={450} className="text-mono-sm" />
          </div>
          <div className="flex items-center justify-between text-light-on-surface-muted">
            <span>Meera → You</span>
            <CurrencyText amount={900} className="text-mono-sm" />
          </div>
        </div>

        <div className="px-4 py-3 border-t border-warm-stone bg-emerald-tint flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Icon
              name="swap_horiz"
              size={18}
              className="text-on-emerald-tint shrink-0"
            />
            <span className="text-body-sm font-semibold text-on-emerald-tint truncate">
              1 transfer settles all
            </span>
          </div>
          <span className="tabular-mono text-mono-sm font-semibold text-on-emerald-tint shrink-0">
            Arjun → You · ₹900
          </span>
        </div>
      </Card>
    ),
  },
  {
    id: "offline",
    title: "Works offline, protected by your devices",
    description:
      "Add expenses without signal and recover anytime via passkey or backup code.",
    renderSpecimen: () => (
      <Card variant="elevated" padding="none" className="w-full overflow-hidden">
        <div className="px-4 py-3 border-b border-warm-stone bg-alabaster flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-label-sm font-semibold text-on-emerald-tint">
            <Icon
              name="verified_user"
              size={16}
              filled
              className="text-emerald"
            />
            Zero-password vault
          </span>
          <span className="text-caption font-mono text-light-on-surface-muted tabular-mono">
            Local-first
          </span>
        </div>

        <div className="px-4 py-3 divide-y divide-warm-stone bg-light-surface-card">
          <div className="py-2 first:pt-0 last:pb-0 flex items-center gap-2.5 text-body-sm text-obsidian">
            <Icon
              name="check_circle"
              size={16}
              filled
              className="text-emerald shrink-0"
            />
            <span className="font-medium">Instant offline entry</span>
          </div>
          <div className="py-2 first:pt-0 last:pb-0 flex items-center gap-2.5 text-body-sm text-obsidian">
            <Icon
              name="refresh"
              size={16}
              className="text-obsidian shrink-0"
            />
            <span className="font-medium">Automatic sync</span>
          </div>
          <div className="py-2 first:pt-0 last:pb-0 flex items-center gap-2.5 text-body-sm text-obsidian">
            <Icon name="key" size={16} className="text-obsidian shrink-0" />
            <span className="font-medium">Passkey &amp; backup code ready</span>
          </div>
        </div>
      </Card>
    ),
  },
];

const slideVariants = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 32 : -32,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -32 : 32,
    opacity: 0,
  }),
};

export function OnboardingCarousel({ onComplete }: OnboardingCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  const isFirst = activeIndex === 0;
  const isLast = activeIndex === SLIDES.length - 1;
  const activeSlide = SLIDES[activeIndex];

  const goToSlide = useCallback(
    (nextIndex: number) => {
      if (
        nextIndex < 0 ||
        nextIndex >= SLIDES.length ||
        nextIndex === activeIndex
      ) {
        return;
      }
      setDirection(nextIndex > activeIndex ? 1 : -1);
      setActiveIndex(nextIndex);
    },
    [activeIndex]
  );

  const handleNext = useCallback(() => {
    if (isLast) {
      onComplete();
      return;
    }
    goToSlide(activeIndex + 1);
  }, [activeIndex, goToSlide, isLast, onComplete]);

  const handlePrev = useCallback(() => {
    if (isFirst) return;
    goToSlide(activeIndex - 1);
  }, [activeIndex, goToSlide, isFirst]);

  return (
    <div
      className="min-h-[100dvh] md:min-h-screen bg-alabaster text-obsidian overflow-x-clip flex flex-col px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") {
          handleNext();
        } else if (e.key === "ArrowLeft") {
          handlePrev();
        }
      }}
    >
      <div className="w-full max-w-[460px] md:max-w-[520px] mx-auto flex-1 flex flex-col justify-between gap-4 sm:gap-6">
        {/* Top Header */}
        <header className="flex items-center justify-between pt-1 shrink-0">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={36} className="md:w-10 md:h-10" />
            <span className="text-title-md font-semibold text-obsidian tracking-tight">
              Splitr
            </span>
          </div>

          <button
            type="button"
            onClick={onComplete}
            className="min-h-[40px] px-3 rounded-full text-label-sm font-semibold text-light-on-surface-muted hover:text-obsidian hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            Skip
          </button>
        </header>

        {/* Swipeable Center Stage */}
        <main className="flex-1 flex flex-col justify-center overflow-hidden py-2">
          <AnimatePresence initial={false} mode="wait" custom={direction}>
            <motion.div
              key={activeSlide.id}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.22, ease: EASE_TACTILE }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.16}
              onDragEnd={(_, info) => {
                if (info.offset.x < -45 || info.velocity.x < -300) {
                  if (!isLast) goToSlide(activeIndex + 1);
                } else if (info.offset.x > 45 || info.velocity.x > 300) {
                  if (!isFirst) goToSlide(activeIndex - 1);
                }
              }}
              className="flex flex-col gap-5 sm:gap-6 touch-pan-y select-none cursor-grab active:cursor-grabbing will-change-transform"
            >
              {activeSlide.renderSpecimen()}

              <div className="space-y-2.5 text-left">
                <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-bold leading-[1.1] tracking-[-0.025em] text-obsidian text-balance">
                  {activeSlide.title}
                </h1>
                <p className="text-body-md text-light-on-surface-muted text-pretty">
                  {activeSlide.description}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Bottom Progress & Navigation Footer */}
        <footer className="flex flex-col gap-4 pt-2 shrink-0">
          <div
            role="tablist"
            aria-label="Onboarding slides"
            className="flex items-center justify-center gap-1.5"
          >
            {SLIDES.map((slide, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Slide ${idx + 1} of ${SLIDES.length}: ${slide.title}`}
                  onClick={() => goToSlide(idx)}
                  className="py-2 px-1 flex items-center justify-center cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-full"
                >
                  <span
                    className={`block h-2 rounded-full transition-all duration-200 ${
                      active
                        ? "w-6 bg-obsidian"
                        : "w-2 bg-warm-stone hover:bg-light-outline-strong"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            {!isFirst && (
              <Button
                type="button"
                variant="secondary"
                onClick={handlePrev}
                aria-label="Previous"
                className="shrink-0 px-4"
              >
                <Icon name="arrow_back" size={18} />
                <span className="hidden sm:inline">Previous</span>
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              onClick={handleNext}
              className="flex-1 w-full"
            >
              <span>{isLast ? "Get started" : "Next"}</span>
              {!isLast && <Icon name="arrow_forward" size={18} />}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}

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

type SplitMode = "equal" | "shares";

interface SplitReceiptRow {
  name: string;
  amount: number;
  shareMultiplier?: string;
  boldName?: boolean;
}

const SPLIT_ROWS: Record<SplitMode, SplitReceiptRow[]> = {
  equal: [
    { name: "You", amount: 1200, boldName: true },
    { name: "Meera", amount: -600 },
    { name: "Arjun", amount: -600 },
  ],
  shares: [
    { name: "You", amount: 1350, boldName: true },
    { name: "Meera", amount: -900, shareMultiplier: "2x" },
    { name: "Arjun", amount: -450, shareMultiplier: "1x" },
  ],
};

function SlideSplitReceipt() {
  const [splitMode, setSplitMode] = useState<SplitMode>("equal");
  const rows = SPLIT_ROWS[splitMode];

  return (
    <Card variant="elevated" padding="none" className="w-full overflow-hidden">
      <div className="px-4 py-[clamp(0.625rem,1.5dvh,0.875rem)] border-b border-warm-stone bg-alabaster/80 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-caption font-semibold uppercase tracking-wider text-light-on-surface-muted block">
            Ledger Receipt
          </span>
          <p className="text-title-md font-semibold text-obsidian truncate tabular-mono">
            Sunday House Dinner · ₹1,800
          </p>
        </div>

        <div
          role="group"
          aria-label="Split mode"
          onPointerDownCapture={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="inline-flex items-center p-0.5 rounded-lg bg-light-surface-subtle border border-warm-stone shrink-0"
        >
          <button
            type="button"
            aria-pressed={splitMode === "equal"}
            onClick={() => setSplitMode("equal")}
            className={`min-h-[30px] px-2.5 rounded-md text-caption font-semibold transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-obsidian ${
              splitMode === "equal"
                ? "bg-obsidian text-on-obsidian"
                : "text-light-on-surface-muted hover:text-obsidian"
            }`}
          >
            Equal
          </button>
          <button
            type="button"
            aria-pressed={splitMode === "shares"}
            onClick={() => setSplitMode("shares")}
            className={`min-h-[30px] px-2.5 rounded-md text-caption font-semibold transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-obsidian ${
              splitMode === "shares"
                ? "bg-obsidian text-on-obsidian"
                : "text-light-on-surface-muted hover:text-obsidian"
            }`}
          >
            By shares
          </button>
        </div>
      </div>

      <div className="px-4 py-[clamp(0.5rem,1.2dvh,0.75rem)] divide-y divide-warm-stone bg-light-surface-card">
        {rows.map((row) => (
          <div
            key={row.name}
            className="py-[clamp(0.45rem,1dvh,0.625rem)] first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`text-obsidian ${
                  row.boldName ? "font-semibold" : "font-medium"
                }`}
              >
                {row.name}
              </span>
              {row.shareMultiplier && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-light-surface-subtle border border-warm-stone font-mono text-caption font-semibold text-light-on-surface-muted tabular-mono">
                  {row.shareMultiplier}
                </span>
              )}
            </div>

            <motion.div
              key={`${row.name}-${splitMode}`}
              initial={{ opacity: 0.55, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14, ease: EASE_TACTILE }}
              className="shrink-0"
            >
              <CurrencyText
                amount={row.amount}
                showSign
                semantic
                className="text-mono-md font-semibold"
              />
            </motion.div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function SlideObsidianSettlement() {
  return (
    <Card variant="obsidian" padding="none" className="w-full overflow-hidden">
      <div className="px-4 py-[clamp(0.625rem,1.5dvh,0.875rem)] space-y-2 bg-obsidian">
        <div className="flex items-center justify-between text-body-sm text-on-obsidian/65">
          <span>Arjun → Meera</span>
          <CurrencyText
            amount={450}
            className="text-mono-sm text-on-obsidian/80"
          />
        </div>
        <div className="flex items-center justify-between text-body-sm text-on-obsidian/65">
          <span>Meera → You</span>
          <CurrencyText
            amount={900}
            className="text-mono-sm text-on-obsidian/80"
          />
        </div>
      </div>

      <div className="flex items-center px-4 py-1.5 bg-obsidian">
        <div className="flex-1 border-t border-white/12" aria-hidden="true" />
        <span className="mx-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-obsidian-inset border border-white/12 text-caption font-mono text-on-obsidian/75 shrink-0">
          <Icon
            name="arrow_downward"
            size={12}
            className="text-emerald shrink-0"
          />
          <span>3 group bills collapsed</span>
        </span>
        <div className="flex-1 border-t border-white/12" aria-hidden="true" />
      </div>

      <div className="px-4 py-[clamp(0.75rem,1.7dvh,1rem)] border-t border-emerald/35 bg-emerald/15 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon
            name="swap_horiz"
            size={18}
            className="text-emerald shrink-0"
          />
          <span className="text-body-sm font-semibold text-on-obsidian truncate">
            1 transfer settles all
          </span>
        </div>
        <span className="tabular-mono text-mono-sm font-semibold text-emerald shrink-0">
          Arjun → You · ₹900
        </span>
      </div>
    </Card>
  );
}

function SlideOfflineVault() {
  return (
    <div className="relative pr-2 pb-2 w-full">
      <div
        aria-hidden="true"
        className="absolute top-2 left-2 right-0 bottom-0 rounded-xl bg-light-surface-subtle border border-warm-stone"
      />
      <Card
        variant="elevated"
        padding="none"
        className="relative w-full overflow-hidden"
      >
        <div className="px-4 py-[clamp(0.5rem,1.2dvh,0.75rem)] border-b border-warm-stone bg-alabaster/80 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-label-sm font-semibold text-obsidian">
            <Icon
              name="verified_user"
              size={15}
              filled
              className="text-emerald shrink-0"
            />
            <span>Device Vault</span>
          </span>
          <span className="text-caption font-mono text-light-on-surface-muted tabular-mono">
            Local-first
          </span>
        </div>

        <div className="px-4 py-[clamp(0.625rem,1.4dvh,0.875rem)] border-b border-warm-stone bg-light-surface-card space-y-2">
          <div className="flex items-center justify-between gap-3 text-body-sm">
            <span className="font-medium text-obsidian truncate">
              Cab to Station
            </span>
            <CurrencyText
              amount={320}
              className="text-mono-sm font-semibold text-obsidian shrink-0"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-tint border border-amber/35 font-mono text-caption font-semibold text-on-amber-tint">
              Pending offline
            </span>
            <Icon
              name="arrow_forward"
              size={14}
              className="text-light-on-surface-muted shrink-0"
            />
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-tint border border-emerald/35 font-mono text-caption font-semibold text-on-emerald-tint">
              <Icon
                name="check_circle"
                size={12}
                filled
                className="text-emerald shrink-0"
              />
              <span>Auto-synced</span>
            </span>
          </div>
        </div>

        <div className="px-4 py-[clamp(0.5rem,1.2dvh,0.75rem)] bg-light-surface-card flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-alabaster border border-warm-stone font-mono text-caption font-semibold text-obsidian whitespace-nowrap">
            <Icon name="key" size={12} className="text-obsidian shrink-0" />
            <span>Passkey</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-alabaster border border-warm-stone font-mono text-caption font-semibold text-obsidian whitespace-nowrap">
            <Icon name="shield" size={12} className="text-obsidian shrink-0" />
            <span>8 Backup Codes</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-alabaster border border-warm-stone font-mono text-caption font-semibold text-obsidian whitespace-nowrap">
            <Icon
              name="qr_code_2"
              size={12}
              className="text-obsidian shrink-0"
            />
            <span>5-min QR</span>
          </span>
        </div>
      </Card>
    </div>
  );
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
    renderSpecimen: () => <SlideSplitReceipt />,
  },
  {
    id: "simplify",
    title: "Fewer payments when you settle up",
    description:
      "Splitr collapses tangled group IOUs into the fewest transfers possible.",
    renderSpecimen: () => <SlideObsidianSettlement />,
  },
  {
    id: "offline",
    title: "Works offline, protected anywhere",
    description:
      "Add expenses without signal and recover anytime via passkey or backup code.",
    renderSpecimen: () => <SlideOfflineVault />,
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
      className="h-[100dvh] overflow-hidden bg-alabaster text-obsidian flex flex-col px-4 sm:px-6 pt-[max(clamp(0.625rem,2dvh,1.25rem),env(safe-area-inset-top))] pb-[max(clamp(0.75rem,2.4dvh,1.5rem),env(safe-area-inset-bottom))]"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") {
          handleNext();
        } else if (e.key === "ArrowLeft") {
          handlePrev();
        }
      }}
    >
      <div className="w-full max-w-[460px] md:max-w-[520px] mx-auto flex-1 min-h-0 flex flex-col justify-between gap-[clamp(0.5rem,1.6dvh,1.25rem)]">
        {/* Top Header */}
        <header className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={34} className="md:w-10 md:h-10" />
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
        <main className="flex-1 min-h-0 flex flex-col justify-center overflow-hidden py-[clamp(0.25rem,0.8dvh,0.75rem)]">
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
              className="flex flex-col gap-[clamp(0.875rem,2.2dvh,1.5rem)] touch-pan-y select-none cursor-grab active:cursor-grabbing will-change-transform"
            >
              {activeSlide.renderSpecimen()}

              <div className="space-y-[clamp(0.375rem,1dvh,0.625rem)] text-left">
                <h1 className="text-[clamp(1.5rem,3.8vw,2.375rem)] font-bold leading-[1.1] tracking-[-0.025em] text-obsidian text-balance">
                  {activeSlide.title}
                </h1>
                <p className="text-[clamp(0.875rem,1.8dvh,0.9375rem)] leading-[1.4] text-light-on-surface-muted text-pretty">
                  {activeSlide.description}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Bottom Progress & Navigation Footer */}
        <footer className="flex flex-col gap-[clamp(0.5rem,1.4dvh,1rem)] pt-1 shrink-0">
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
                  className="py-1.5 px-1 flex items-center justify-center cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-full"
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

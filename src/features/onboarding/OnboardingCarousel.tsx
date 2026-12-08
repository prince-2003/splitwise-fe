import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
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

interface SlideSplitReceiptProps {
  onInteract?: () => void;
}

function SlideSplitReceipt({ onInteract }: SlideSplitReceiptProps) {
  const [splitMode, setSplitMode] = useState<SplitMode>("equal");
  const rows = SPLIT_ROWS[splitMode];

  return (
    <Card variant="elevated" padding="none" className="w-full overflow-hidden">
      <div className="px-4 py-[clamp(0.45rem,1.1dvh,0.75rem)] border-b border-warm-stone bg-alabaster/80 flex items-center justify-between gap-3">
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
            onClick={() => {
              setSplitMode("equal");
              onInteract?.();
            }}
            className={`min-h-[44px] md:min-h-[30px] px-2.5 rounded-md text-caption font-semibold transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-obsidian ${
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
            onClick={() => {
              setSplitMode("shares");
              onInteract?.();
            }}
            className={`min-h-[44px] md:min-h-[30px] px-2.5 rounded-md text-caption font-semibold transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-obsidian ${
              splitMode === "shares"
                ? "bg-obsidian text-on-obsidian"
                : "text-light-on-surface-muted hover:text-obsidian"
            }`}
          >
            By shares
          </button>
        </div>
      </div>

      <div className="px-4 py-[clamp(0.45rem,1.1dvh,0.75rem)] divide-y divide-warm-stone bg-light-surface-card">
        {rows.map((row) => (
          <div
            key={row.name}
            className="py-[clamp(0.45rem,1.1dvh,0.75rem)] first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm"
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
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: EASE_TACTILE }}
        className="px-4 py-[clamp(0.45rem,1.1dvh,0.75rem)] space-y-2 bg-obsidian"
      >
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
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2, delay: 0.08, ease: EASE_TACTILE }}
        className="flex items-center px-4 py-1.5 bg-obsidian"
      >
        <div className="flex-1 border-t border-on-obsidian/12" aria-hidden="true" />
        <span className="mx-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-obsidian-inset border border-on-obsidian/12 text-caption font-mono text-on-obsidian/75 shrink-0">
          <Icon
            name="arrow_downward"
            size={12}
            className="text-emerald shrink-0"
          />
          <span>3 group bills collapsed</span>
        </span>
        <div className="flex-1 border-t border-on-obsidian/12" aria-hidden="true" />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.14, ease: EASE_TACTILE }}
        className="px-4 py-[clamp(0.45rem,1.1dvh,0.75rem)] border-t border-emerald/35 bg-emerald/15 flex items-center justify-between gap-3"
      >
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
      </motion.div>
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
        <div className="px-4 py-[clamp(0.45rem,1.1dvh,0.75rem)] border-b border-warm-stone bg-alabaster/80 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-label-sm font-semibold text-obsidian">
            <Icon
              name="verified_user"
              size={15}
              filled
              className="text-emerald shrink-0"
            />
            <span>Device vault</span>
          </span>
          <span className="text-caption font-mono text-light-on-surface-muted tabular-mono">
            Local-first
          </span>
        </div>

        <div className="px-4 py-[clamp(0.45rem,1.1dvh,0.75rem)] border-b border-warm-stone bg-light-surface-card space-y-2">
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
            <motion.span
              initial={{ opacity: 0.6 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.16, ease: EASE_TACTILE }}
              className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-tint border border-amber/35 font-mono text-caption font-semibold text-on-amber-tint"
            >
              Pending offline
            </motion.span>
            <motion.span
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.18, delay: 0.08, ease: EASE_TACTILE }}
              className="inline-flex items-center shrink-0"
            >
              <Icon
                name="arrow_forward"
                size={14}
                className="text-light-on-surface-muted shrink-0"
              />
            </motion.span>
            <motion.span
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, delay: 0.14, ease: EASE_TACTILE }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-tint border border-emerald/35 font-mono text-caption font-semibold text-on-emerald-tint"
            >
              <Icon
                name="check_circle"
                size={12}
                filled
                className="text-emerald shrink-0"
              />
              <span>Auto-synced</span>
            </motion.span>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.18, ease: EASE_TACTILE }}
          className="px-4 py-[clamp(0.45rem,1.1dvh,0.75rem)] bg-light-surface-card flex flex-wrap items-center gap-1.5"
        >
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-alabaster border border-warm-stone font-mono text-caption font-semibold text-obsidian whitespace-nowrap">
            <Icon name="key" size={12} className="text-obsidian shrink-0" />
            <span>Passkey</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-alabaster border border-warm-stone font-mono text-caption font-semibold text-obsidian whitespace-nowrap">
            <Icon name="shield" size={12} className="text-obsidian shrink-0" />
            <span>8 Backup codes</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-alabaster border border-warm-stone font-mono text-caption font-semibold text-obsidian whitespace-nowrap">
            <Icon
              name="qr_code_2"
              size={12}
              className="text-obsidian shrink-0"
            />
            <span>5-min QR</span>
          </span>
        </motion.div>
      </Card>
    </div>
  );
}

interface SlideSpec {
  id: string;
  title: string;
  description: string;
  renderSpecimen: (onInteract?: () => void) => ReactNode;
}

const SLIDES: SlideSpec[] = [
  {
    id: "ledger",
    title: "Every shared bill, crystal clear",
    description:
      "Log rent, dinners, or trips once — everyone's share updates instantly.",
    renderSpecimen: (onInteract) => (
      <SlideSplitReceipt onInteract={onInteract} />
    ),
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

const AUTO_ADVANCE_MS = 4200;

export function OnboardingCarousel({ onComplete }: OnboardingCarouselProps) {
  const slidePanelId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isInteractionPaused, setIsInteractionPaused] = useState(false);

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
      setIsInteractionPaused(false);
      setIsDragging(false);
      setDirection(nextIndex > activeIndex ? 1 : -1);
      setActiveIndex(nextIndex);
    },
    [activeIndex]
  );

  useEffect(() => {
    if (isLast || isHovered || isDragging || isInteractionPaused) {
      return;
    }
    const timer = window.setTimeout(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev < SLIDES.length - 1 ? prev + 1 : prev));
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [activeIndex, isLast, isHovered, isDragging, isInteractionPaused]);

  const handleSpecimenInteract = useCallback(() => {
    setIsInteractionPaused(true);
  }, []);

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
      tabIndex={0}
      role="region"
      aria-roledescription="carousel"
      aria-label="Splitr onboarding"
      className="h-[100dvh] max-h-[100dvh] overflow-hidden bg-alabaster text-obsidian flex flex-col px-4 sm:px-6 pt-[max(clamp(0.5rem,1.6dvh,1.25rem),env(safe-area-inset-top))] pb-[max(clamp(0.625rem,2dvh,1.5rem),env(safe-area-inset-bottom))] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          handleNext();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          handlePrev();
        }
      }}
    >
      <div className="w-full max-w-[460px] md:max-w-[520px] mx-auto flex-1 min-h-0 flex flex-col justify-between gap-[clamp(0.5rem,1.4dvh,1.25rem)]">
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
        <main
          id={slidePanelId}
          role="tabpanel"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className="flex-1 min-h-0 flex flex-col justify-center overflow-y-auto overflow-x-hidden no-scrollbar py-[clamp(0.25rem,1dvh,0.75rem)]"
        >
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
              onDragStart={() => setIsDragging(true)}
              onDragEnd={(_, info) => {
                setIsDragging(false);
                if (info.offset.x < -45 || info.velocity.x < -300) {
                  if (!isLast) goToSlide(activeIndex + 1);
                } else if (info.offset.x > 45 || info.velocity.x > 300) {
                  if (!isFirst) goToSlide(activeIndex - 1);
                }
              }}
              className="flex flex-col items-center gap-[clamp(0.75rem,2dvh,1.5rem)] touch-pan-y select-none cursor-grab active:cursor-grabbing will-change-transform"
            >
              <div className="min-h-[clamp(11rem,26dvh,13.5rem)] flex items-center justify-center w-full">
                {activeSlide.renderSpecimen(handleSpecimenInteract)}
              </div>

              <div className="space-y-[clamp(0.375rem,1dvh,0.625rem)] text-center max-w-md mx-auto">
                <h1 className="text-[clamp(1.375rem,3.5vw,2.25rem)] font-bold leading-[1.1] tracking-[-0.025em] text-obsidian text-balance">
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
        <footer className="flex flex-col gap-[clamp(0.375rem,1.2dvh,1rem)] pt-1 shrink-0">
          <div
            role="tablist"
            aria-label="Onboarding slides"
            className="flex items-center justify-center gap-1.5"
          >
            {SLIDES.map((slide, idx) => {
              const active = idx === activeIndex;
              const autoTicking =
                active &&
                !isLast &&
                !isHovered &&
                !isDragging &&
                !isInteractionPaused;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={slidePanelId}
                  aria-label={`Slide ${idx + 1} of ${SLIDES.length}: ${slide.title}`}
                  onClick={() => goToSlide(idx)}
                  className="py-1.5 px-1 flex items-center justify-center cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-full"
                >
                  <span
                    className={`relative overflow-hidden block h-2 rounded-full transition-all duration-200 ${
                      active
                        ? "w-8 bg-warm-stone"
                        : "w-2 bg-warm-stone hover:bg-light-outline-strong"
                    }`}
                  >
                    {active && (
                      <motion.span
                        key={`${slide.id}-${autoTicking ? "tick" : "hold"}`}
                        style={{ transformOrigin: "left" }}
                        initial={{ scaleX: autoTicking ? 0 : 1 }}
                        animate={{ scaleX: 1 }}
                        transition={
                          autoTicking
                            ? {
                                duration: AUTO_ADVANCE_MS / 1000,
                                ease: "linear",
                              }
                            : { duration: 0.16, ease: EASE_TACTILE }
                        }
                        className="absolute inset-0 rounded-full bg-obsidian will-change-transform"
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <LayoutGroup id="carousel-footer-nav">
            <div className="flex items-center gap-2.5">
              <AnimatePresence initial={false} mode="popLayout">
                {!isFirst && (
                  <motion.div
                    key="carousel-prev"
                    layout
                    initial={{ opacity: 0, x: -12, scale: 0.96 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -12, scale: 0.96 }}
                    transition={{ duration: 0.22, ease: EASE_TACTILE }}
                    className="shrink-0"
                  >
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handlePrev}
                      aria-label="Previous"
                      className="px-4 min-h-[44px]!"
                    >
                      <Icon name="arrow_back" size={18} />
                      <span className="hidden sm:inline">Previous</span>
                    </Button>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.div
                layout
                transition={{ duration: 0.24, ease: EASE_TACTILE }}
                className="flex-1 min-w-0"
              >
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleNext}
                  className="w-full min-h-[44px]!"
                >
                  <span>{isLast ? "Get started" : "Next"}</span>
                  {!isLast && <Icon name="arrow_forward" size={18} />}
                </Button>
              </motion.div>
            </div>
          </LayoutGroup>
        </footer>
      </div>
    </div>
  );
}

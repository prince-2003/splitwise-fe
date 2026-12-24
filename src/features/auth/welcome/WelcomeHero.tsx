import { motion } from "motion/react";
import { CurrencyText } from "@/components/CurrencyText";
import { EASE_TACTILE } from "@/components/motion";

/** Headline and, on desktop, an example bill. */
export function WelcomeHero() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_TACTILE }}
      className="md:col-span-7 flex flex-col items-start text-left gap-[clamp(0.375rem,1dvh,1rem)] mb-[clamp(0.75rem,1.8dvh,1.25rem)] md:mb-0"
    >
      <h1 className="text-hero font-bold text-light-on-surface text-balance max-w-xl md:order-2">
        Split trips &amp; rent. Zero passwords.
      </h1>

      <p className="text-body-md text-light-on-surface-muted text-pretty max-w-prose md:order-3">
        Track shared bills and trips. Works offline.
      </p>

      {/* Itemized Ledger Specimen Card (Desktop) */}
      <aside
        aria-label="Example Splitr bill breakdown"
        className="hidden md:block md:order-4 w-full max-w-md bg-light-surface-card border border-warm-stone rounded-xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-warm-stone bg-alabaster/70 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-caption leading-4 font-semibold text-light-on-surface-muted block">
              Ledger Specimen
            </span>
            <p className="text-title-md font-semibold text-light-on-surface truncate">
              Sunday House Dinner
            </p>
          </div>
          <div className="text-right shrink-0">
            <CurrencyText
              amount={1800}
              className="text-mono-lg font-semibold text-light-on-surface block"
            />
            <span className="text-label-sm text-light-on-surface-muted block">
              Paid once · Split 3 ways
            </span>
          </div>
        </div>

        <div className="px-4 py-3 divide-y divide-warm-stone">
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
            <span className="text-light-on-surface">
              <strong className="font-semibold">You</strong>{" "}
              <span className="text-light-on-surface-muted">get back</span>
            </span>
            <CurrencyText
              amount={1200}
              showSign
              className="text-mono-md font-semibold text-light-success"
            />
          </div>
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
            <span className="text-light-on-surface">
              <strong className="font-semibold">Meera</strong>{" "}
              <span className="text-light-on-surface-muted">owes</span>
            </span>
            <CurrencyText
              amount={-600}
              showSign
              className="text-mono-md font-semibold text-light-error"
            />
          </div>
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
            <span className="text-light-on-surface">
              <strong className="font-semibold">Arjun</strong>{" "}
              <span className="text-light-on-surface-muted">owes</span>
            </span>
            <CurrencyText
              amount={-600}
              showSign
              className="text-mono-md font-semibold text-light-error"
            />
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-warm-stone bg-light-surface-subtle/60 flex items-center justify-between gap-2 text-label-sm">
          <span className="text-light-on-surface-muted">Simplified net</span>
          <span className="text-mono-sm font-semibold text-light-on-surface">
            1 transfer settles all
          </span>
        </div>
      </aside>
    </motion.div>
  );
}

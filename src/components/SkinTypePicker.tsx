import { SKIN_TYPES } from "@/lib/opinionAggregate";
import { SKIN_TYPE_LABELS, type SkinTypeKey } from "@/lib/skinTypes";

/** "Your skin type" row under the search header. Single select; tapping the active chip clears it. */
export default function SkinTypePicker({
  active,
  showQuestion,
  onPick,
  onClear,
  onDismissQuestion,
}: {
  active: SkinTypeKey | null;
  showQuestion: boolean;
  onPick: (skin: SkinTypeKey) => void;
  onClear: () => void;
  onDismissQuestion: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Your skin type"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-brand-border bg-card px-4 py-2.5 md:px-0"
    >
      <span className="text-[12px] font-medium text-brand-espresso">
        {showQuestion ? "What's your skin type?" : "Your skin type"}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {SKIN_TYPES.map((skin) => {
          const selected = active === skin;
          return (
            <button
              key={skin}
              type="button"
              aria-pressed={selected}
              onClick={() => (selected ? onClear() : onPick(skin))}
              className={
                selected
                  ? "min-h-8 rounded-full border border-brand-crimson bg-brand-crimson px-3 py-1 text-[12px] font-medium text-white"
                  : "min-h-8 rounded-full border border-brand-border bg-card px-3 py-1 text-[12px] font-medium text-brand-espresso"
              }
            >
              {SKIN_TYPE_LABELS[skin]}
            </button>
          );
        })}
        {showQuestion && (
          <button
            type="button"
            onClick={onDismissQuestion}
            className="min-h-8 px-1.5 py-1 text-[12px] font-medium text-brand-muted underline"
          >
            Not sure
          </button>
        )}
      </div>
    </div>
  );
}

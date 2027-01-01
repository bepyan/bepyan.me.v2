import { motion, useReducedMotion } from 'motion/react';
import { useId } from 'react';

import { cn } from '~/lib/utils';

export function SegmentedControl<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: readonly T[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  // 한 페이지에 토글이 여러 개면 layoutId가 겹쳐 배경이 서로 건너간다
  const layoutId = useId();
  const reduceMotion = useReducedMotion();

  return (
    <div
      className={cn(
        'isolate flex gap-1 rounded-full border p-1 text-sm',
        className,
      )}
    >
      {items.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={value === item}
          className="relative rounded-full px-3 py-1 capitalize transition-transform duration-100 ease-out [-webkit-tap-highlight-color:transparent] active:scale-[0.97] motion-reduce:transition-none"
          onClick={() => onChange(item)}
        >
          {value === item && (
            <motion.span
              layoutId={layoutId}
              className="absolute inset-0 rounded-full bg-gray-200"
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { type: 'spring', duration: 0.25, bounce: 0 }
              }
            />
          )}
          <span className="relative z-10">{item}</span>
        </button>
      ))}
    </div>
  );
}

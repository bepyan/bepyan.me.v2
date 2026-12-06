import type { ReactNode } from 'react';

import { cn } from '~/libs/utils';

const COLORS = [
  'from-rose-400 to-orange-300',
  'from-sky-500 to-indigo-400',
  'from-emerald-400 to-lime-300',
];

export function ScrollPreview({
  contentClassName,
  children,
}: {
  contentClassName?: string;
  children?: ReactNode;
}) {
  return (
    <div className="bg-page relative h-[420px] w-full max-w-[320px] overflow-hidden rounded-3xl border">
      <div className={cn('h-full overflow-y-auto px-5', contentClassName)}>
        <p className="text-xl font-semibold">Lorem ipsum</p>
        {COLORS.map((color, i) => (
          <div key={color}>
            <div
              className={cn('mt-5 h-36 rounded-2xl bg-linear-to-br', color)}
            />
            <p className="mt-4 text-sm leading-relaxed">
              {i % 2 === 0
                ? 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'
                : 'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.'}
            </p>
          </div>
        ))}
      </div>
      {children}
    </div>
  );
}

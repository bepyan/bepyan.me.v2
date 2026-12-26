'use client';

import { motion } from 'motion/react';
import { type ReactNode, type Ref, useState } from 'react';
import useMeasure from 'react-use-measure';

import { cn } from '~/libs/utils';

function Wrapper({
  className,
  children,
  ref,
}: {
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      className={cn(
        'bg-page relative h-20 overflow-hidden rounded-lg border',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Easing() {
  const [ref, bounds] = useMeasure();
  const [on, setOn] = useState(false);

  const list = ['ease-in', 'ease-out', 'ease-in-out'] as const;

  return (
    <Wrapper ref={ref} className="flex h-40 flex-col justify-center gap-1">
      {list.map((item) => (
        <div key={item} className="flex items-center gap-2 px-5">
          <span className="w-20 text-xs">{item}</span>
          <button
            key={item}
            className={cn(
              'h-10 w-10 rounded-full bg-gray-200 transition duration-1000',
              item,
            )}
            style={{
              transform: `translateX(${on ? bounds.width - 170 : 0}px)`,
            }}
            onClick={() => setOn((prev) => !prev)}
          />
        </div>
      ))}
    </Wrapper>
  );
}

export function Linear() {
  return (
    <Wrapper>
      <motion.div
        className="flex h-full w-max items-center"
        animate={{ x: ['0%', '-50%'] }}
        transition={{ duration: 60, ease: 'linear', repeat: Infinity }}
      >
        {[...Array(40)].map((_, i) => (
          <div key={i} className="mr-2">
            Linear
          </div>
        ))}
      </motion.div>
    </Wrapper>
  );
}

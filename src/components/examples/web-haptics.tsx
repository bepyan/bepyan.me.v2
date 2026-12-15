'use client';

import { type ReactNode, useRef, useState } from 'react';
import { renderSVG } from 'uqr';

import { cn } from '~/libs/utils';

// iPadOS는 데스크톱 UA(MacIntel)를 쓰므로 터치 지원으로 구분한다
const isIOS =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function vibrate() {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(15);
}

/**
 * 실제 탭이 label에 닿게 덮어 숨은 switch로 trusted click을 넘긴다.
 * 부모의 ::after 터치 영역이 label을 덮지 않게 z-index로 올린다
 */
function HapticOverlay() {
  if (!isIOS) return null;
  return (
    <label
      aria-hidden
      className="absolute inset-0 z-1 touch-manipulation [-webkit-tap-highlight-color:transparent]"
    >
      <input
        type="checkbox"
        // @types/react에 switch 속성이 없다
        {...{ switch: '' }}
        tabIndex={-1}
        className="invisible absolute m-0 size-px"
        // label이 넘긴 click이 부모 onClick을 한 번 더 부르지 않게 막는다
        onClick={(e) => e.stopPropagation()}
      />
    </label>
  );
}

function DemoButton({
  label,
  count,
  onClick,
  children,
}: {
  label: string;
  count: number;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        className="text-heading relative rounded-full border px-4 py-2 text-sm transition-transform duration-100 ease-out [-webkit-tap-highlight-color:transparent] active:scale-[0.97] motion-reduce:transition-none"
        onClick={onClick}
      >
        {label}
        {children}
      </button>
      <span
        className={cn(
          'text-xs tabular-nums',
          count === 0 ? 'text-gray-400' : 'text-gray-600',
        )}
      >
        onClick × {count}
      </span>
    </div>
  );
}

/** 버튼 이름은 글에서 부르는 대안 이름을 받는다 */
export function HapticDemo({ labels }: { labels: [string, string] }) {
  const switchRef = useRef<HTMLLabelElement>(null);
  const [scripted, setScripted] = useState(0);
  const [overlay, setOverlay] = useState(0);

  return (
    <div className="flex justify-center gap-6">
      {/* web-haptics처럼 화면 밖 switch를 스크립트로 누르는 방식 */}
      <label ref={switchRef} hidden>
        <input type="checkbox" {...{ switch: '' }} />
      </label>
      <DemoButton
        label={labels[0]}
        count={scripted}
        onClick={() => {
          vibrate();
          switchRef.current?.click();
          setScripted((n) => n + 1);
        }}
      />
      <DemoButton
        label={labels[1]}
        count={overlay}
        onClick={() => {
          vibrate();
          setOverlay((n) => n + 1);
        }}
      >
        <HapticOverlay />
      </DemoButton>
    </div>
  );
}

/** 데스크톱에서 읽는 중이면 지금 페이지를 휴대폰으로 열 수 있게 QR을 보여 준다 */
export function PageQr({ label }: { label: string }) {
  const [svg] = useState(() =>
    renderSVG(location.origin + location.pathname, { border: 2 }),
  );

  return (
    <figure className="flex flex-col items-center gap-2 pointer-coarse:hidden">
      <div
        className="size-32 overflow-hidden rounded-lg [&_svg]:size-full"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <figcaption className="text-xs text-gray-500">{label}</figcaption>
    </figure>
  );
}

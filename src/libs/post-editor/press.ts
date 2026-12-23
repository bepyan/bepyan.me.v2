export interface Press {
  target: HTMLElement;
  offsetX: number;
  offsetY: number;
}

interface PressOptions {
  isEnabled: () => boolean;
  findTarget: (node: Element) => HTMLElement | undefined;
}

const CLICK_TOLERANCE = 4;

/** 편집하던 블록이 포커스를 잃고 닫히면 click 전에 본문이 밀리므로, 누른 순간의 대상을 돌려준다. */
export const trackPress = ({
  isEnabled,
  findTarget,
}: PressOptions): ((click: MouseEvent) => Press | undefined) => {
  let down: { event: MouseEvent; press: Press } | undefined;

  const createPress = (e: MouseEvent): Press | undefined => {
    const target = e.target instanceof Element && findTarget(e.target);
    if (!target) return undefined;
    const { left, top } = target.getBoundingClientRect();
    return { target, offsetX: e.clientX - left, offsetY: e.clientY - top };
  };

  window.addEventListener(
    'mousedown',
    (event) => {
      const press =
        isEnabled() && event.button === 0 ? createPress(event) : undefined;
      down = press && { event, press };
    },
    { capture: true },
  );

  return (click) => {
    const last = down;
    down = undefined;
    const isSamePoint =
      last &&
      click.detail > 0 &&
      Math.hypot(
        click.clientX - last.event.clientX,
        click.clientY - last.event.clientY,
      ) <= CLICK_TOLERANCE;
    return isSamePoint ? last.press : createPress(click);
  };
};

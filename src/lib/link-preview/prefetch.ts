import { loadPreview } from './load';
import { trimSlash } from './shared';

const MARGIN = '200px';

const canPrefetch = () => {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return (
    !import.meta.env.DEV &&
    !connection?.saveData &&
    matchMedia('(hover: hover) and (pointer: fine)').matches
  );
};

export const prefetchNearby = (links: HTMLAnchorElement[]): void => {
  if (links.length === 0 || !canPrefetch()) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        void loadPreview(trimSlash((target as HTMLAnchorElement).pathname));
      }
    },
    { rootMargin: MARGIN },
  );
  links.forEach((link) => observer.observe(link));
};

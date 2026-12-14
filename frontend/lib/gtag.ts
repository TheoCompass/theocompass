type GtagParams = Record<string, unknown>;
type GtagFunction = (...args: unknown[]) => void;

declare global {
  interface Window {
    gtag?: GtagFunction;
    dataLayer?: unknown[];
  }
}

/**
 * `window.gtag` only exists after consent: the loader in `app/[locale]/Analytics.tsx`
 * mounts the GA4 script once the visitor accepts. Before that, or when analytics
 * is declined, these helpers are silent no-ops.
 */
export const trackEvent = (eventName: string, params: GtagParams = {}) => {
  if (typeof window !== 'undefined') {
    window.gtag?.('event', eventName, params);
  }
};

export const trackPageView = (pageTitle: string, pagePath: string) => {
  if (typeof window !== 'undefined') {
    window.gtag?.('event', 'page_view', {
      page_title: pageTitle,
      page_location: pagePath,
      page_path: pagePath
    });
  }
};

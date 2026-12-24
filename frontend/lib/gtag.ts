type GtagParams = Record<string, unknown>;
type GtagFunction = (...args: unknown[]) => void;
declare global {
  interface Window {
    gtag?: GtagFunction;
    dataLayer?: unknown[];
  }
}
export const trackEvent = (eventName: string, params: GtagParams = {}) => {
  if (typeof window !== 'undefined') {
    window.gtag?.('event', eventName, params);
  }
};

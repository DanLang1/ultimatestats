import * as Sentry from '@sentry/react-native';
import type { SeverityLevel } from '@sentry/react-native';
import Constants from 'expo-constants';

// The only module that imports the Sentry SDK; everything else goes through these exports.
export { wrap, wrapExpoRouterErrorBoundary } from '@sentry/react-native';

export function initializeSentry() {
  const environment = Constants.expoConfig?.extra?.appVariant;
  const isDevelopment = __DEV__ || environment === 'development';

  Sentry.init({
    dsn: isDevelopment ? undefined : process.env.EXPO_PUBLIC_SENTRY_DSN,
    environment,
    enabled: !isDevelopment,
    integrations: [Sentry.expoRouterIntegration()],
  });
}

/**
 * Reports an error the app handled itself (caught, shown to the user, or recovered from).
 * Uncaught errors, unhandled rejections, and route error boundaries are reported automatically.
 * `area` becomes a searchable Sentry tag; keep it short and stable.
 */
export function reportError(area: string, error: unknown, extra?: Record<string, unknown>): void {
  console.error(`[${area}]`, error);
  Sentry.captureException(error, { tags: { area }, extra });
}

type BreadcrumbOptions = {
  data?: Record<string, unknown>;
  level?: SeverityLevel;
};

/**
 * Records what the app was doing so later crash reports show the steps that led up to them.
 * `area` becomes the breadcrumb category; keep it short and stable.
 */
export function logBreadcrumb(area: string, message: string, options?: BreadcrumbOptions): void {
  Sentry.addBreadcrumb({ category: area, message, ...options });
}

/** Reports a persisted Zustand store's `onRehydrateStorage` failure; no-op when hydration succeeded. */
export function reportHydrationError(store: string, error: unknown): void {
  if (error) reportError('store-hydration', error, { store });
}

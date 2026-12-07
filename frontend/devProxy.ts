/** The local app the development server forwards `/api` to. */
export const APP_ORIGIN = 'http://127.0.0.1:8080'
/** The development server's own page, which `pnpm frontend:dev` serves. */
export const DEV_ORIGIN = 'http://127.0.0.1:5173'

/**
 * The Origin to forward to the local app. The app accepts writes only from its own origin, so a
 * request from the development page is presented as coming from the app; any other origin passes
 * through unchanged and is still refused.
 */
export function proxiedOrigin(origin: string | undefined): string | undefined {
  return origin === DEV_ORIGIN ? APP_ORIGIN : origin
}

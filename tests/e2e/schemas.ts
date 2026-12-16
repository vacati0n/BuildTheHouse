/**
 * Tên schema của hai máy chủ E2E chính. Để riêng một file vì cả
 * `playwright.config.ts` lẫn `global-setup.ts` đều cần, mà
 * `playwright.config.ts` thì không nên kéo theo `keycloak-env.ts`.
 */
export const E2E_SCHEMA = "e2e";
export const EMPTY_SCHEMA = "e2e_empty";

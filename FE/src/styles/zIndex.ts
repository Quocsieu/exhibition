/**
 * Centralized z-index layering tokens for the V28 3D Exhibition overlay stack.
 * Prevents overlay collision drift across HUD, badges, product cards, and modals.
 */
export const Z_INDEX = {
  ENV_BADGE: 26,
  HUD: 30,
  PRODUCT_CARD_BACKDROP: 44,
  PRODUCT_CARD: 45,
  MODAL_BACKDROP: 60,
  MODAL: 61,
  TOAST: 80,
} as const;

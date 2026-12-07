/**
 * White-label brand derivation. Pure and framework-free so it can run on the server
 * (metadata, favicon) and in the client (BrandProvider) with identical results.
 */
export interface Brand {
  /** Full owner name, or "Your dashboard" when OWNER_NAME is missing. */
  ownerName: string;
  /** Name used in sentences. PRODUCT_NAME, else the owner's name, else "Dashboard". */
  productName: string;
  /** Up to two uppercase initials for the monogram, or "·" when there is no owner. */
  initials: string;
  /** First word of the owner's name; empty when there is no owner. */
  firstName: string;
  hasOwner: boolean;
}

export const FALLBACK_OWNER = "Your dashboard";
export const FALLBACK_PRODUCT = "Dashboard";
export const FALLBACK_INITIALS = "·";

export function deriveBrand(ownerName?: string | null, productName?: string | null): Brand {
  const owner = (ownerName ?? "").trim();
  const product = (productName ?? "").trim();
  const words = owner.split(/\s+/).filter(Boolean);
  // First character of the first two words. Array.from keeps emoji / astral characters whole.
  const initials = words
    .slice(0, 2)
    .map((w) => Array.from(w)[0] ?? "")
    .join("")
    .toUpperCase();

  return {
    ownerName: owner || FALLBACK_OWNER,
    productName: product || owner || FALLBACK_PRODUCT,
    initials: initials || FALLBACK_INITIALS,
    firstName: words[0] ?? "",
    hasOwner: owner.length > 0,
  };
}

/** Brand as configured by the environment (inlined at build/dev-start via next.config.ts). */
export function getEnvBrand(): Brand {
  return deriveBrand(process.env.NEXT_PUBLIC_OWNER_NAME, process.env.NEXT_PUBLIC_PRODUCT_NAME);
}

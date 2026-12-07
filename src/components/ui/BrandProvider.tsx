"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { deriveBrand, type Brand } from "@/lib/brand";

const BrandContext = createContext<Brand>(deriveBrand());

export interface BrandProviderProps {
  /** Comes from the OWNER_NAME env var. */
  ownerName?: string;
  /** Optional PRODUCT_NAME override; defaults to the owner's name. */
  productName?: string;
  children: ReactNode;
}

/** Wrap the app once. Everything that shows a name reads it through useBrand(). */
export function BrandProvider({ ownerName, productName, children }: BrandProviderProps) {
  const brand = useMemo(() => deriveBrand(ownerName, productName), [ownerName, productName]);
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): Brand {
  return useContext(BrandContext);
}

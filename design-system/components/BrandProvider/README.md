# BrandProvider

Context provider that white-labels the whole dashboard from one environment variable.

**Consumer provides:** `ownerName` (string, from `OWNER_NAME` env — exposed to the client as `NEXT_PUBLIC_OWNER_NAME`, `VITE_OWNER_NAME` or `EXPO_PUBLIC_OWNER_NAME` depending on framework) and optional `productName`.

```tsx
<BrandProvider ownerName={process.env.NEXT_PUBLIC_OWNER_NAME}>
  <App />
</BrandProvider>
```

- Every user-facing string that used to say a product name (e.g. "How long Atlas waits…") reads `useBrand().productName` instead; it falls back to the owner's name.
- Also set `document.title` to `` `${ownerName} · ${page}` `` and the favicon to the monogram.
- Empty or missing env → neutral fallback "Your dashboard" with a "·" monogram; never crash.

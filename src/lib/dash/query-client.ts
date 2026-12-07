import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { isLocked, isNotRunning, shouldRetry } from "./errors";
import { setDashboardLocked } from "./lock";
import { STALE } from "./refresh";

/**
 * One QueryClient for the app. Any query or mutation that fails with LOCKED (HTTP 423) locks the
 * whole dashboard; the lock gate then unmounts the UI, which stops every poll.
 *
 * A call that fails because its workflow isn't published means the agents were paused (maybe from
 * another device), which doesn't answer 423. That re-asks `security/status`, and the lock gate
 * shows whichever screen it says.
 */
export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => onError(client, error, query.queryKey),
    }),
    mutationCache: new MutationCache({ onError: (error) => onError(client, error) }),
    defaultOptions: {
      queries: {
        staleTime: STALE.default,
        retry: shouldRetry,
        refetchOnWindowFocus: true,
        refetchIntervalInBackground: false,
      },
      mutations: { retry: false },
    },
  });
  return client;
}

let refreshingStatus = false;

function onError(client: QueryClient, error: unknown, queryKey?: readonly unknown[]) {
  if (isLocked(error)) {
    setDashboardLocked(true);
    void client.cancelQueries();
    return;
  }
  // The status call itself failing must not ask for the status again.
  if (!isNotRunning(error) || queryKey?.[1] === "security/status" || refreshingStatus) return;
  refreshingStatus = true;
  void client
    .refetchQueries({ queryKey: ["dash", "security/status"] }, { cancelRefetch: false })
    .finally(() => {
      refreshingStatus = false;
    });
}

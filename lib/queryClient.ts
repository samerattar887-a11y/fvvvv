
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Data is considered stale immediately for freshness
      staleTime: 0, 
      
      // OPTIMIZATION: Keep unused data in memory for 10 minutes.
      // This prevents the app from purging all data when the user is idle 
      // for a short time, avoiding massive re-fetching freezes when they return.
      gcTime: 1000 * 60 * 10, 
      
      retry: 1,
      
      refetchOnMount: true,
      refetchOnWindowFocus: false, // CRITICAL: Prevent refetch storm on wake-up
      refetchOnReconnect: false,   // CRITICAL: Prevent refetch storm on connection restore
      networkMode: 'always',       // Ensures queries try to execute even if browser thinks it's offline (common bug on wake-up)
    },
    mutations: {
        retry: 0,
        networkMode: 'always'
    }
  },
});

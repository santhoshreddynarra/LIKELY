import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode
} from "react";
import type {
  AuthUser,
  StudentAccountPayload,
  StudentProfileSummary,
  UserPreferenceSummary
} from "@likely/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchCurrentAccount, logoutAccount } from "@/lib/api";

export const AUTH_QUERY_KEY = ["auth", "me"] as const;

interface AuthContextValue {
  account: StudentAccountPayload | null;
  user: AuthUser | null;
  profile: StudentProfileSummary | null;
  preference: UserPreferenceSummary | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  setAccountCache: (account: StudentAccountPayload | null) => void;
  refreshAccount: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: fetchCurrentAccount,
    retry: false,
    staleTime: 60_000
  });

  const setAccountCache = useCallback(
    (account: StudentAccountPayload | null) => {
      void queryClient.cancelQueries({ queryKey: AUTH_QUERY_KEY });
      if (account) {
        queryClient.setQueryData(AUTH_QUERY_KEY, account);
      } else {
        queryClient.setQueryData(AUTH_QUERY_KEY, null);
      }
    },
    [queryClient]
  );

  const refreshAccount = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
  }, [queryClient]);

  const logout = useCallback(async () => {
    await logoutAccount();
    void queryClient.cancelQueries({ queryKey: AUTH_QUERY_KEY });
    queryClient.setQueryData(AUTH_QUERY_KEY, null);
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== AUTH_QUERY_KEY[0]
    });
  }, [queryClient]);

  const account = meQuery.isError ? null : (meQuery.data ?? null);

  const value = useMemo<AuthContextValue>(
    () => ({
      account,
      user: account?.user ?? null,
      profile: account?.profile ?? null,
      preference: account?.preference ?? null,
      isLoading: meQuery.isLoading,
      isAuthenticated: Boolean(account?.user),
      setAccountCache,
      refreshAccount,
      logout
    }),
    [account, meQuery.isLoading, setAccountCache, refreshAccount, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

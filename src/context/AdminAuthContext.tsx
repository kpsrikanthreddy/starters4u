import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

export interface AdminUser {
  userId: string;
  name: string;
  username?: string;
  email: string;
  role:
    | 'SUPER_ADMIN'
    | 'RESTAURANT_OWNER'
    | 'RESTAURANT_ADMIN'
    | 'BRANCH_MANAGER'
    | 'CASHIER'
    | 'KITCHEN'
    | 'STAFF'
    | string;
  restaurantId: string;
  branchId?: string;
  restaurantName?: string;
  branchName?: string;
  restaurantSlug?: string;
}

export interface AuthorizedBranch {
  id: string;
  name: string;
  slug?: string;
  isActive?: boolean;
}

export interface RestaurantInfo {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string;
  currency: string;
}

interface AdminAuthContextType {
  user: AdminUser | null;
  restaurant: RestaurantInfo | null;
  authorizedBranches: AuthorizedBranch[];
  selectedBranchId: string | null;
  setSelectedBranchId: (branchId: string | null) => void;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSuperAdmin: boolean;
  login: (identifier: string, passwordOrPin: string, restaurantSlug?: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
  adminFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  refreshProfile: () => Promise<void>;
  switchRestaurantContext: (target: RestaurantInfo) => void;
  clearRestaurantContext: () => void;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

const LOCAL_STORAGE_TOKEN_KEY = 'starters4u_admin_jwt_token';
const LOCAL_STORAGE_USER_KEY = 'starters4u_admin_user_profile';
const SESSION_TARGET_RESTAURANT_KEY = 'starters4u_superadmin_target_restaurant';
const SESSION_SELECTED_BRANCH_KEY = 'starters4u_admin_selected_branch';

function isPlatformSuperAdminRole(role?: string | null): boolean {
  const r = String(role || '').trim().toUpperCase();
  return r === 'SUPER_ADMIN' || r === 'SUPERADMIN' || r === 'PLATFORM_ADMIN';
}

function readStoredTargetRestaurant(): RestaurantInfo | null {
  try {
    const raw = sessionStorage.getItem(SESSION_TARGET_RESTAURANT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.id === 'string' && parsed.id.trim()) {
      return parsed;
    }
  } catch {}
  return null;
}

function readStoredSelectedBranch(): string | null {
  try {
    const raw = sessionStorage.getItem(SESSION_SELECTED_BRANCH_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LOCAL_STORAGE_TOKEN_KEY);
    } catch {
      return null;
    }
  });

  const [user, setUser] = useState<AdminUser | null>(null);
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [authorizedBranches, setAuthorizedBranches] = useState<AuthorizedBranch[]>([]);
  const [selectedBranchId, setSelectedBranchIdState] = useState<string | null>(() =>
    typeof window !== 'undefined' ? readStoredSelectedBranch() : null
  );
  const [targetRestaurant, setTargetRestaurant] = useState<RestaurantInfo | null>(() =>
    typeof window !== 'undefined' ? readStoredTargetRestaurant() : null
  );
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const isSuperAdmin = isPlatformSuperAdminRole(user?.role);

  const setSelectedBranchId = useCallback((branchId: string | null) => {
    const normalized = branchId && branchId.trim() ? branchId.trim() : null;
    setSelectedBranchIdState(normalized);
    try {
      if (normalized) {
        sessionStorage.setItem(SESSION_SELECTED_BRANCH_KEY, normalized);
      } else {
        sessionStorage.removeItem(SESSION_SELECTED_BRANCH_KEY);
      }
    } catch {}
  }, []);

  const switchRestaurantContext = useCallback((target: RestaurantInfo) => {
    setTargetRestaurant(target);
    setRestaurant(target);
    setAuthorizedBranches([]);
    setSelectedBranchId(null);
    try {
      sessionStorage.setItem(SESSION_TARGET_RESTAURANT_KEY, JSON.stringify(target));
    } catch {}
  }, [setSelectedBranchId]);

  const clearRestaurantContext = useCallback(() => {
    setTargetRestaurant(null);
    setAuthorizedBranches([]);
    setSelectedBranchId(null);
    try {
      sessionStorage.removeItem(SESSION_TARGET_RESTAURANT_KEY);
    } catch {}
  }, [setSelectedBranchId]);

  // Authenticated fetch wrapper that automatically appends Authorization header,
  // x-restaurant-id when Platform Super Admin targets a restaurant, and x-branch-id when outlet-scoped
  const adminFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers || {});
      const activeToken =
        token || (typeof window !== 'undefined' ? localStorage.getItem(LOCAL_STORAGE_TOKEN_KEY) : null);
      if (activeToken) {
        headers.set('Authorization', `Bearer ${activeToken}`);
      }
      if (isPlatformSuperAdminRole(user?.role) && !headers.has('x-restaurant-id')) {
        const activeTarget = targetRestaurant || (typeof window !== 'undefined' ? readStoredTargetRestaurant() : null);
        if (activeTarget?.id) {
          headers.set('x-restaurant-id', activeTarget.id);
        }
      }
      if (selectedBranchId && !headers.has('x-branch-id')) {
        headers.set('x-branch-id', selectedBranchId);
      }
      if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(input, {
        ...init,
        headers,
      });
    },
    [token, user?.role, targetRestaurant, selectedBranchId]
  );

  // Verify and refresh active session with the backend server
  const refreshProfile = useCallback(async () => {
    const activeToken =
      token || (typeof window !== 'undefined' ? localStorage.getItem(LOCAL_STORAGE_TOKEN_KEY) : null);

    if (!activeToken) {
      setUser(null);
      setRestaurant(null);
      setAuthorizedBranches([]);
      setSelectedBranchId(null);
      setIsVerified(false);
      setIsLoading(false);
      return;
    }

    try {
      const storedTarget = typeof window !== 'undefined' ? readStoredTargetRestaurant() : null;
      const reqHeaders: Record<string, string> = {
        Authorization: `Bearer ${activeToken}`,
        'Content-Type': 'application/json',
      };
      if (storedTarget?.id) {
        reqHeaders['x-restaurant-id'] = storedTarget.id;
      }

      const res = await fetch('/api/admin/me', {
        headers: reqHeaders,
      });

      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          const effectiveToken = data.token || activeToken;
          const userIsSuper = isPlatformSuperAdminRole(data.user.role);
          const branches: AuthorizedBranch[] = Array.isArray(data.authorizedBranches)
            ? data.authorizedBranches
            : [];
          setUser(data.user);
          setAuthorizedBranches(branches);
          if (effectiveToken !== token) {
            setToken(effectiveToken);
          }
          setIsVerified(true);

          const currentStoredBranch = typeof window !== 'undefined' ? readStoredSelectedBranch() : null;
          if (branches.length === 1) {
            setSelectedBranchId(branches[0].id);
          } else if (currentStoredBranch && branches.some((b) => String(b.id) === String(currentStoredBranch))) {
            setSelectedBranchId(currentStoredBranch);
          } else if (data.user.branchId && branches.some((b) => String(b.id) === String(data.user.branchId))) {
            setSelectedBranchId(data.user.branchId);
          } else {
            setSelectedBranchId(null);
          }

          try {
            localStorage.setItem(LOCAL_STORAGE_TOKEN_KEY, effectiveToken);
            localStorage.setItem(LOCAL_STORAGE_USER_KEY, JSON.stringify(data.user));
            if (!userIsSuper) {
              sessionStorage.removeItem(SESSION_TARGET_RESTAURANT_KEY);
              setTargetRestaurant(null);
            }
          } catch {}

          if (data.restaurant) {
            setRestaurant(data.restaurant);
          } else if (data.user?.restaurantId) {
            setRestaurant({
              id: data.user.restaurantId,
              name: data.user.restaurantName || 'Restaurant Admin',
              slug: data.user.restaurantSlug || '',
              currency: 'INR',
            });
          }
        } else {
          throw new Error('User payload missing');
        }
      } else {
        // Token invalid, expired, or rejected by server: clear all credentials immediately
        setToken(null);
        setUser(null);
        setRestaurant(null);
        setAuthorizedBranches([]);
        setSelectedBranchId(null);
        setTargetRestaurant(null);
        setIsVerified(false);
        try {
          localStorage.removeItem(LOCAL_STORAGE_TOKEN_KEY);
          localStorage.removeItem(LOCAL_STORAGE_USER_KEY);
          sessionStorage.removeItem(SESSION_TARGET_RESTAURANT_KEY);
        } catch {}
      }
    } catch (err) {
      console.warn('[AdminAuth] Notice verifying session profile with server:', err);
      // Fail closed: do not grant access if server validation fails
      setToken(null);
      setUser(null);
      setRestaurant(null);
      setAuthorizedBranches([]);
      setSelectedBranchId(null);
      setTargetRestaurant(null);
      setIsVerified(false);
      try {
        localStorage.removeItem(LOCAL_STORAGE_TOKEN_KEY);
        localStorage.removeItem(LOCAL_STORAGE_USER_KEY);
        sessionStorage.removeItem(SESSION_TARGET_RESTAURANT_KEY);
      } catch {}
    } finally {
      setIsLoading(false);
    }
  }, [token, setSelectedBranchId]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (
    identifier: string,
    passwordOrPin: string,
    restaurantSlug?: string
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      const cleanId = identifier.trim();
      const cleanCred = passwordOrPin.trim();
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: cleanId,
          username: cleanId,
          email: cleanId,
          password: cleanCred,
          pin: cleanCred,
          ...(restaurantSlug ? { restaurantSlug } : {}),
        }),
      });

      const data = await res.json();

      if (res.ok && data.success && data.token) {
        const branches: AuthorizedBranch[] = Array.isArray(data.authorizedBranches)
          ? data.authorizedBranches
          : [];
        setToken(data.token);
        setUser(data.user);
        setAuthorizedBranches(branches);
        setIsVerified(true);
        setTargetRestaurant(null);
        if (branches.length === 1) {
          setSelectedBranchId(branches[0].id);
        } else if (data.user?.branchId && branches.some((b) => String(b.id) === String(data.user.branchId))) {
          setSelectedBranchId(data.user.branchId);
        } else {
          setSelectedBranchId(null);
        }
        if (data.restaurant) {
          setRestaurant(data.restaurant);
        }
        try {
          localStorage.setItem(LOCAL_STORAGE_TOKEN_KEY, data.token);
          localStorage.setItem(LOCAL_STORAGE_USER_KEY, JSON.stringify(data.user));
          sessionStorage.removeItem(SESSION_TARGET_RESTAURANT_KEY);
        } catch {}
        return { success: true };
      }

      return {
        success: false,
        message: data.error || data.message || 'Invalid credentials. Please verify your username/email and password.',
      };
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Network error while attempting to log in.',
      };
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    setToken(null);
    setUser(null);
    setRestaurant(null);
    setAuthorizedBranches([]);
    setSelectedBranchId(null);
    setTargetRestaurant(null);
    setIsVerified(false);
    try {
      localStorage.removeItem(LOCAL_STORAGE_TOKEN_KEY);
      localStorage.removeItem(LOCAL_STORAGE_USER_KEY);
      sessionStorage.removeItem(SESSION_TARGET_RESTAURANT_KEY);
    } catch {}
  };

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        restaurant: isSuperAdmin && targetRestaurant ? targetRestaurant : restaurant,
        authorizedBranches,
        selectedBranchId,
        setSelectedBranchId,
        token,
        isAuthenticated: Boolean(token && user && isVerified),
        isLoading,
        isSuperAdmin,
        login,
        logout,
        adminFetch,
        refreshProfile,
        switchRestaurantContext,
        clearRestaurantContext,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
};

export const useAdminAuth = () => {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error('useAdminAuth must be used within an AdminAuthProvider');
  }
  return context;
};

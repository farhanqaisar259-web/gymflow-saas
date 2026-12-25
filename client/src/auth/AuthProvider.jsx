import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../api/client.js";
import { AuthContext } from "./AuthContext.js";

const organizationStorageKey = "gym_active_organization";

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeOrganizationId, setActiveOrganizationIdState] = useState(
    () => localStorage.getItem(organizationStorageKey) || ""
  );

  const applySession = useCallback((data) => {
    setSession(data);
    const available = data?.organizations || [];
    setActiveOrganizationIdState((current) => {
      const selected = available.some((item) => item.id === current)
        ? current
        : available[0]?.id || "";
      if (selected) localStorage.setItem(organizationStorageKey, selected);
      else localStorage.removeItem(organizationStorageKey);
      return selected;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const response = await apiRequest("/auth/me");
      applySession(response.data);
    } catch {
      setSession(null);
      setActiveOrganizationIdState("");
      localStorage.removeItem(organizationStorageKey);
    } finally {
      setLoading(false);
    }
  }, [applySession]);

  useEffect(() => {
    // Loading the server session is the effect's external synchronization job.
    // oxlint-disable-next-line react/set-state-in-effect
    refresh();
  }, [refresh]);

  useEffect(() => {
    const clearExpiredSession = () => {
      setSession(null);
      setActiveOrganizationIdState("");
      localStorage.removeItem(organizationStorageKey);
    };
    window.addEventListener("gym:unauthenticated", clearExpiredSession);
    return () => window.removeEventListener("gym:unauthenticated", clearExpiredSession);
  }, []);

  const login = useCallback(async (credentials) => {
    const response = await apiRequest("/auth/login", { method: "POST", body: credentials });
    applySession(response.data);
  }, [applySession]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    applySession(null);
  }, [applySession]);

  const setActiveOrganizationId = useCallback((id) => {
    localStorage.setItem(organizationStorageKey, id);
    setActiveOrganizationIdState(id);
  }, []);

  const updateProfile = useCallback(async (displayName) => {
    const response = await apiRequest("/auth/profile", {
      method: "PATCH",
      body: { displayName },
    });
    setSession((current) => ({ ...current, user: response.data }));
    return response.data;
  }, []);

  const activeOrganization = useMemo(
    () => session?.organizations?.find(
      (organization) => organization.id === activeOrganizationId
    ) || null,
    [session, activeOrganizationId]
  );
  const permissions = useMemo(
    () => activeOrganization?.permissions || [],
    [activeOrganization]
  );
  const hasPermission = useCallback(
    (permission) => permissions.includes(permission),
    [permissions]
  );

  const value = useMemo(
    () => ({
      user: session?.user || null,
      organizations: session?.organizations || [],
      activeOrganization,
      activeOrganizationId,
      permissions,
      hasPermission,
      setActiveOrganizationId,
      loading,
      login,
      logout,
      refresh,
      updateProfile,
    }),
    [session, activeOrganization, activeOrganizationId, permissions, hasPermission, loading,
      login, logout, refresh, setActiveOrganizationId, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

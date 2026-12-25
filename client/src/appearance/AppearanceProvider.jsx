import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext.js";
import { getAppearance } from "./appearance.api.js";
import { AppearanceContext } from "./AppearanceContext.js";
import { applyAppearance, defaultAppearance } from "./appearance.js";

export function AppearanceProvider({ children }) {
  const { activeOrganizationId } = useAuth();
  const [settings, setSettings] = useState(defaultAppearance);
  const [loading, setLoading] = useState(false);
  const apply = useCallback((next) => { const value = { ...defaultAppearance, ...next }; setSettings(value); applyAppearance(value); }, []);
  useEffect(() => {
    let active = true;
    // Reset first so one organization's design never flashes into another organization.
    // oxlint-disable-next-line react/set-state-in-effect
    apply(defaultAppearance); setLoading(Boolean(activeOrganizationId));
    if (!activeOrganizationId) return () => { active = false; };
    getAppearance(activeOrganizationId).then((response) => { if (active) apply(response.data.settings); })
      .catch(() => { if (active) apply(defaultAppearance); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeOrganizationId, apply]);
  const value = useMemo(() => ({ settings, loading, apply }), [settings, loading, apply]);
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

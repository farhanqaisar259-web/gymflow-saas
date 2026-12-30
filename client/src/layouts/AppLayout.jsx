import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import Icon from "../components/ui/Icon.jsx";
import { useToast } from "../components/ui/ToastContext.js";

const pageTitles = [
  ["/super-admin", "Super Admin HQ"],
  ["/dashboard", "Dashboard"],
  ["/gym-hub", "Gym SaaS Hub"],
  ["/pos", "Quick POS & Services"],
  ["/cleaner", "Cleaner & Housekeeping"],
  ["/trainer-hub", "Trainer Hub"],
  ["/member-portal", "Member Portal"],
  ["/ai", "Personal AI"],
  ["/messages", "Staff messages"],
  ["/games/target-trainer", "Target Trainer"],
  ["/games/reaction", "Gym Reaction"],
  ["/games/chess", "Chess"],
  ["/games/ludo", "Ludo"],
  ["/games/memory", "Memory Challenge"],
  ["/games/snake", "Gym Snake"],
  ["/games/runner", "Gym Runner"],
  ["/games/emoji-bounce", "Emoji Bounce"],
  ["/games/powerlifter", "Powerlifter 3D"],
  ["/games/boxing", "Gym Boxing 3D"],
  ["/games/hoop", "Gym Hoop 3D"],
  ["/games/quiz", "Fitness Quiz Blitz"],
  ["/games/sky-strike", "Sky Strike 3D"],
  ["/games", "GymFlow Games"],
  ["/membership-plans", "Membership plans"],
  ["/people", "People & Shared Identity"],
  ["/members", "Members"],
  ["/attendance", "Attendance"],
  ["/admissions", "Gym admissions"],
  ["/hr/departments", "HR departments"],
  ["/hr", "HR operations"],
  ["/trainers", "Trainers"],
  ["/commerce", "Inventory, purchasing & retail"],
  ["/files", "File manager"],
  ["/reports", "Reports"],
  ["/accounting/customer-ledgers", "Customer ledgers"],
  ["/accounting/vouchers", "Voucher register"],
  ["/accounting/reports", "Accounting reports"],
  ["/accounting", "Accounting workspace"],
  ["/products", "Products"],
  ["/users", "Users"],
  ["/roles", "Roles"],
  ["/settings/appearance", "Appearance settings"],
  ["/profile", "My profile"],
  ["/access-denied", "Access denied"],
];

function NavigationLink({ to, icon, children, onNavigate, end = true }) {
  return (
    <NavLink className={({ isActive }) => isActive ? "nav-link nav-link--active" : "nav-link"} end={end} to={to} onClick={onNavigate}>
      <Icon name={icon} />
      <span>{children}</span>
    </NavLink>
  );
}

function NavigationGroup({ label, active = false, children, defaultOpen = false }) {
  const panelId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const expanded = active || open;

  return (
    <div className={`nav-group ${expanded ? "nav-group--open" : ""}`}>
      <button aria-controls={panelId} aria-expanded={expanded} className="nav-group__toggle" onClick={() => setOpen((current) => !current)} type="button">
        <span>{label}</span><Icon name="chevronDown" size={14} />
      </button>
      <div className="nav-group__items" hidden={!expanded} id={panelId}>{children}</div>
    </div>
  );
}

function AppLayout() {
  const { notify } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const { user, organizations, activeOrganization, activeOrganizationId, setActiveOrganizationId, hasPermission, logout } = useAuth();
  const location = useLocation();
  const accountRef = useRef(null);
  const menuTriggerRef = useRef(null);
  const drawerCloseRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (menuOpen && event.key === "Tab") {
        const focusable = [...document.querySelectorAll(
          "#app-navigation a[href], #app-navigation button:not([disabled])"
        )];
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
      if (event.key !== "Escape") return;
      if (accountOpen) setAccountOpen(false);
      if (menuOpen) {
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    };
    const handlePointerDown = (event) => {
      if (accountOpen && !accountRef.current?.contains(event.target)) setAccountOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [accountOpen, menuOpen]);

  useEffect(() => {
    if (menuOpen) drawerCloseRef.current?.focus();
  }, [menuOpen]);

  const initials = user.displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  const roles = activeOrganization?.roles || [];
  const roleLabel = roles.length
    ? roles.map((role) => role.charAt(0).toUpperCase() + role.slice(1)).join(", ")
    : "Account access";
  const pageTitle = pageTitles.find(([path]) => location.pathname.startsWith(path))?.[1] || "GymFlow";
  const routeIsActive = (...paths) => paths.some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`));

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside aria-label="Application navigation" className={`sidebar ${menuOpen ? "sidebar--open" : ""}`} id="app-navigation">
        <div className="sidebar__top">
          <Link aria-label="GymFlow dashboard" className="brand" onClick={() => setMenuOpen(false)} to="/dashboard">
            <span className="brand__mark">GF</span>
            <span><strong>GymFlow</strong><small>Management</small></span>
          </Link>
          <button aria-label="Close navigation" className="icon-button sidebar__close" onClick={() => { setMenuOpen(false); menuTriggerRef.current?.focus(); }} ref={drawerCloseRef} type="button"><Icon name="close" /></button>
        </div>

        <nav aria-label="Main navigation" className="sidebar__nav">
          <div className="nav-group nav-group--primary">
            <NavigationLink icon="dashboard" onNavigate={() => setMenuOpen(false)} to="/dashboard">Dashboard</NavigationLink>
          </div>
          {(hasPermission("people.read") || hasPermission("members.read") || hasPermission("attendance.read") || hasPermission("membership_plans.read") || hasPermission("admissions.view")) && (
            <NavigationGroup active={routeIsActive("/people", "/members", "/attendance", "/membership-plans", "/admissions")} label="Members & admissions">
              {hasPermission("people.read") && <NavigationLink icon="profile" onNavigate={() => setMenuOpen(false)} to="/people">People</NavigationLink>}
              {hasPermission("members.read") && <NavigationLink icon="users" onNavigate={() => setMenuOpen(false)} to="/members">Members</NavigationLink>}
              {hasPermission("attendance.read") && <NavigationLink icon="activity" onNavigate={() => setMenuOpen(false)} to="/attendance">Attendance</NavigationLink>}
              {hasPermission("membership_plans.read") && <NavigationLink icon="products" onNavigate={() => setMenuOpen(false)} to="/membership-plans">Membership plans</NavigationLink>}
              {hasPermission("admissions.view") && <NavigationLink icon="users" onNavigate={() => setMenuOpen(false)} to="/admissions">Admissions</NavigationLink>}
            </NavigationGroup>
          )}
          {(hasPermission("hr.departments.read") || hasPermission("employees.read") || hasPermission("trainers.read")) && (
            <NavigationGroup active={routeIsActive("/hr", "/trainers")} label="HR & staff">
              {hasPermission("employees.read") && <NavigationLink icon="users" onNavigate={() => setMenuOpen(false)} to="/hr">Employees</NavigationLink>}
              {hasPermission("hr.departments.read") && <NavigationLink icon="building" onNavigate={() => setMenuOpen(false)} to="/hr/departments">Departments</NavigationLink>}
              {hasPermission("trainers.read") && <NavigationLink icon="activity" onNavigate={() => setMenuOpen(false)} to="/trainers">Trainers</NavigationLink>}
            </NavigationGroup>
          )}
          {(hasPermission("products.read") || hasPermission("inventory.read") || hasPermission("files.read") || hasPermission("reports.view")) && (
            <NavigationGroup active={routeIsActive("/products", "/commerce", "/files", "/reports")} label="Operations & reports">
              {hasPermission("products.read") && <NavigationLink icon="products" onNavigate={() => setMenuOpen(false)} to="/products">Products</NavigationLink>}
              {hasPermission("inventory.read") && <NavigationLink icon="products" onNavigate={() => setMenuOpen(false)} to="/commerce">Inventory & retail</NavigationLink>}
              {hasPermission("files.read") && <NavigationLink icon="building" onNavigate={() => setMenuOpen(false)} to="/files">Files</NavigationLink>}
              {hasPermission("reports.view") && <NavigationLink icon="dashboard" onNavigate={() => setMenuOpen(false)} to="/reports">Reports</NavigationLink>}
            </NavigationGroup>
          )}
          {(hasPermission("accounting.ledger.view") || hasPermission("customers.ledger.view") || hasPermission("vouchers.view") || hasPermission("accounting.reports.view")) && (
            <NavigationGroup active={routeIsActive("/accounting")} label="Accounting & finance">
              {hasPermission("accounting.ledger.view") && <NavigationLink icon="building" onNavigate={() => setMenuOpen(false)} to="/accounting">Chart & journals</NavigationLink>}
              {hasPermission("customers.ledger.view") && <NavigationLink icon="activity" onNavigate={() => setMenuOpen(false)} to="/accounting/customer-ledgers">Customer ledgers</NavigationLink>}
              {hasPermission("vouchers.view") && <NavigationLink icon="products" onNavigate={() => setMenuOpen(false)} to="/accounting/vouchers">Vouchers</NavigationLink>}
              {hasPermission("accounting.reports.view") && <NavigationLink icon="dashboard" onNavigate={() => setMenuOpen(false)} to="/accounting/reports">Reports</NavigationLink>}
            </NavigationGroup>
          )}
          {(hasPermission("users.read") || hasPermission("roles.read") || hasPermission("settings.appearance.manage")) && (
            <NavigationGroup active={routeIsActive("/users", "/roles", "/settings")} label="Users & settings">
              {hasPermission("users.read") && <NavigationLink icon="users" onNavigate={() => setMenuOpen(false)} to="/users">Users</NavigationLink>}
              {hasPermission("roles.read") && <NavigationLink icon="profile" onNavigate={() => setMenuOpen(false)} to="/roles">Roles</NavigationLink>}
              {hasPermission("settings.appearance.manage") && <NavigationLink icon="sparkles" onNavigate={() => setMenuOpen(false)} to="/settings/appearance">Appearance</NavigationLink>}
            </NavigationGroup>
          )}
          <div className="nav-group nav-group--primary">
            <span className="nav-group__label">Workspace</span>
            {user?.isSuperAdmin && <NavigationLink icon="building" onNavigate={() => setMenuOpen(false)} to="/super-admin">Super Admin HQ</NavigationLink>}
            {(hasPermission("users.create") || hasPermission("members.create")) && <NavigationLink icon="building" onNavigate={() => setMenuOpen(false)} to="/gym-hub">Gym SaaS Hub</NavigationLink>}
            {(hasPermission("retail.sell") || hasPermission("pos.sell")) && <NavigationLink icon="products" onNavigate={() => setMenuOpen(false)} to="/pos">Quick POS</NavigationLink>}
            {hasPermission("cleaner.tasks.read") && <NavigationLink icon="activity" onNavigate={() => setMenuOpen(false)} to="/cleaner">Cleaner Hub</NavigationLink>}
            {(hasPermission("trainer.plans.manage") || hasPermission("trainers.read")) && <NavigationLink icon="activity" onNavigate={() => setMenuOpen(false)} to="/trainer-hub">Trainer Hub</NavigationLink>}
            {(hasPermission("member.portal.read") || hasPermission("members.read")) && <NavigationLink icon="profile" onNavigate={() => setMenuOpen(false)} to="/member-portal">Member Portal</NavigationLink>}
            <NavigationLink end={false} icon="sparkles" onNavigate={() => setMenuOpen(false)} to="/ai">Personal AI</NavigationLink>
            <NavigationLink icon="send" onNavigate={() => setMenuOpen(false)} to="/messages">Messages</NavigationLink>
            <NavigationLink end={false} icon="gamepad" onNavigate={() => setMenuOpen(false)} to="/games">Games</NavigationLink>
          </div>
          <div className="nav-group nav-group--account">
            <span className="nav-group__label">Account</span>
            <NavigationLink icon="profile" onNavigate={() => setMenuOpen(false)} to="/profile">My profile</NavigationLink>
          </div>
        </nav>

        <div className="sidebar__workspace">
          <span aria-hidden="true" className="gf-live-dot" />
          <div><small>Active workspace</small><strong>{activeOrganization?.name || "No active organization"}</strong></div>
        </div>
      </aside>

      {menuOpen && <button aria-label="Close navigation" className="sidebar-scrim" onClick={() => setMenuOpen(false)} type="button" />}

      <div className="shell__main">
        <header className="app-header">
          <div className="app-header__context">
            <button aria-controls="app-navigation" aria-expanded={menuOpen} aria-label="Open navigation" className="menu-button" onClick={() => setMenuOpen(true)} ref={menuTriggerRef} type="button"><Icon name="menu" /></button>
            <div className="gf-breadcrumb">
              <span className="gf-breadcrumb__root">{activeOrganization?.name || "Workspace"}</span>
              <span aria-hidden="true" className="gf-breadcrumb__sep">/</span>
              <strong className="gf-breadcrumb__current">{pageTitle}</strong>
            </div>
          </div>

          <div className="app-header__actions">
            <label className="organization-control">
              <span className="sr-only">Active organization</span>
              <Icon name="building" size={18} />
              <select
                aria-label="Active organization"
                disabled={organizations.length === 0}
                value={activeOrganizationId}
                onChange={(event) => setActiveOrganizationId(event.target.value)}
              >
                {organizations.length === 0 && <option value="">No active organization</option>}
                {organizations.map((organization) => <option value={organization.id} key={organization.id}>{organization.name}</option>)}
              </select>
            </label>

            <div className="account-menu" ref={accountRef}>
              <button aria-controls="account-menu-panel" aria-expanded={accountOpen} aria-haspopup="true" className="account-menu__trigger" onClick={() => setAccountOpen((open) => !open)} type="button">
                <span aria-hidden="true" className="avatar">{initials}</span>
                <span className="account-menu__identity"><strong>{user.displayName}</strong><small>{roleLabel}</small></span>
                <Icon name="chevronDown" size={16} />
              </button>
              {accountOpen && (
                <div aria-label="Account menu" className="account-menu__panel" id="account-menu-panel">
                  <div className="account-menu__summary"><strong>{user.displayName}</strong><span>{user.email}</span><small>{roleLabel}</small></div>
                  <Link onClick={() => setAccountOpen(false)} to="/profile"><Icon name="profile" />My profile</Link>
                  <button disabled={loggingOut} onClick={async () => {
                    if (loggingOut) return;
                    setLoggingOut(true);
                    try { await logout(); }
                    catch { notify("Logout could not be confirmed. You are still signed in; please try again.", "error"); }
                    finally { setLoggingOut(false); }
                  }} type="button"><Icon name="logout" />{loggingOut ? "Logging out..." : "Log out"}</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="page" id="main-content"><Outlet key={activeOrganizationId} /></main>
      </div>
    </div>
  );
}

export default AppLayout;




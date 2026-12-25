export function getRoleHomePath(organization) {
  const roles = organization?.roles || [];
  if (roles.includes("admin") || roles.includes("manager") || roles.includes("receptionist")) {
    return "/dashboard";
  }
  if (roles.includes("cleaner")) return "/cleaner";
  if (roles.includes("trainer")) return "/trainer-hub";
  if (roles.includes("member")) return "/member-portal";
  return "/dashboard";
}

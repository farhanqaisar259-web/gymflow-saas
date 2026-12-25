# Organization appearance settings

GymFlow keeps its original blue, green, white, and navy palette until an authorized user saves a different organization theme. Appearance is organization-scoped: saving in one workspace does not affect another workspace.

## Access and permissions

All active staff can read and use the saved appearance. Only a user with `settings.appearance.manage` can see **Settings > Appearance** or change/reset the organization theme. Migration 019 grants this permission to system administrators and to existing organization roles whose key or name is exactly `Manager`. If a Manager role is created later, an administrator must enable **Manage organization appearance** in the Roles screen.

System administrators retain access because GymFlow's RBAC model gives them full authority. Ordinary staff, admission staff, members, and other roles cannot write appearance settings unless the permission is deliberately added to their role. The API independently enforces the permission and CSRF protection; hiding the menu is not the security boundary.

## How to use it

1. Sign in with an authorized manager or administrator account and choose the organization.
2. Open **Settings > Appearance**.
3. Pick Original GymFlow, Midnight Studio, Emerald Club, or Frosted Light as a starting point, or adjust the controls individually.
4. Review the live preview and contrast indicator. Changes are local preview only until **Save for organization** is selected.
5. Use **Restore original** to return to the original GymFlow design.

## Controls

- Brand, accent/success, page, card, text, muted text, border, and danger colors.
- Solid or glass card finish, compact/comfortable/spacious density, corner roundness, and text scale.
- Reduced/standard/expressive motion, none/soft/floating shadows, subtle/strong/no glow.
- Original/theme-matched/accent sidebar and focused/wide/full content width.
- Presets are editable starting points, not separate permanent modes.

The UI applies a saved theme whenever the active organization changes. The server validates an exact, bounded settings schema, persists it atomically, isolates it by organization, and audits saves and resets.

## Interaction polish and accessibility

Data-loading screens use skeleton placeholders. Eligible cards lift subtly according to the selected motion level. A successful member check-in triggers a short non-blocking confetti celebration. The operating-system reduced-motion preference and GymFlow's Reduced motion option collapse animations and transitions to effectively zero duration.

There is currently no workout-completion workflow in this repository, so no workout completion event was invented. Confetti is connected to the implemented attendance check-in workflow only.

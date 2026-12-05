// ponytail: the native menu is iOS only, like Profile's. Android and the web keep each step's own Skip button; give them a menu when those builds ship.
export function StepMenu(_: { onSkip?: () => void; onLogOut?: () => void }) {
  return null;
}

/** Injected into the header iframe. Desktop only: option → trigger; trigger and narrow viewports stay put. */
export const LANG_TRIGGER_TO_FOCUS_SOURCE = `function langTriggerToFocus(active, desktop) {
  if (!desktop || !active || !active.closest) return null;
  var switcher = active.closest("[data-vt-injected-lang-switcher]");
  if (!switcher) return null;
  var trigger = switcher.querySelector(".lang-switcher-trigger");
  if (!trigger || trigger === active) return null;
  return trigger;
}`;

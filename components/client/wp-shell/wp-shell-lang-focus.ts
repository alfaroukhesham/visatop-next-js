interface ILangFocusNode {
  closest?: (selector: string) => ILangFocusNode | null;
  querySelector?: (selector: string) => ILangFocusNode | null;
  focus?: () => void;
}

/** Desktop only: an option returns its trigger. The trigger itself, a narrow viewport, and anything outside the switcher return null. */
export const langTriggerToFocus = (
  active: ILangFocusNode | null,
  desktop: boolean,
): ILangFocusNode | null => {
  if (!desktop || !active || typeof active.closest !== "function") return null;
  const switcher = active.closest("[data-vt-injected-lang-switcher]");
  if (!switcher || typeof switcher.querySelector !== "function") return null;
  const trigger = switcher.querySelector(".lang-switcher-trigger");
  if (!trigger || trigger === active) return null;
  return trigger;
};

/** Same rules as langTriggerToFocus, written for the header iframe script. */
export const LANG_TRIGGER_TO_FOCUS_SOURCE = `function langTriggerToFocus(active, desktop) {
  if (!desktop || !active || !active.closest) return null;
  var switcher = active.closest("[data-vt-injected-lang-switcher]");
  if (!switcher) return null;
  var trigger = switcher.querySelector(".lang-switcher-trigger");
  if (!trigger || trigger === active) return null;
  return trigger;
}`;

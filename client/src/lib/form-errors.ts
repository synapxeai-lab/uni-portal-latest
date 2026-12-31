/**
 * After any form is submitted, brings its first field with an error into view
 * and puts the cursor in it, so a mistake scrolled out of sight isn't missed.
 * Field errors carry `data-error`; globals.css also mutes the form's submit
 * button until those fields are changed.
 */
const ERROR = "[data-error]";
/** How long to wait for the server's own field errors. */
const WAIT_MS = 15_000;

function showFirstError(form: HTMLFormElement) {
  const error = form.querySelector<HTMLElement>(ERROR);
  if (!error) return false;
  const field = error.parentElement ?? error;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  field.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  [...field.querySelectorAll<HTMLElement>("input, select, textarea, button")]
    .find((control) => control.offsetParent && !control.matches(":disabled, [type=file], [type=hidden]"))
    ?.focus({ preventScroll: true });
  return true;
}

/** Some forms keep an error until the next submit: count its field as dealt with once it changes. */
function markEdited(event: Event) {
  for (let el = event.target as HTMLElement | null; el && el.tagName !== "FORM"; el = el.parentElement) {
    const error = el.querySelector<HTMLElement>(`:scope > ${ERROR}`);
    if (error) {
      error.dataset.edited = "";
      return;
    }
  }
}

export function installFormErrorFocus() {
  document.addEventListener("input", markEdited);
  let stopWaiting = () => {};
  document.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      stopWaiting();
      for (const error of form.querySelectorAll<HTMLElement>(ERROR)) delete error.dataset.edited;
      // Once the form has shown (or cleared) its own errors.
      const check = setTimeout(() => {
        if (showFirstError(form)) return;
        // Nothing yet: the server may still refuse a field, unless they start changing things.
        const observer = new MutationObserver(() => {
          // A moment later, when the fields are enabled again after saving.
          if (form.querySelector(ERROR)) {
            stopWaiting();
            setTimeout(() => showFirstError(form), 50);
          }
        });
        const giveUp = setTimeout(() => stopWaiting(), WAIT_MS);
        const typed = () => stopWaiting();
        stopWaiting = () => {
          observer.disconnect();
          clearTimeout(giveUp);
          form.removeEventListener("input", typed);
        };
        observer.observe(form, { childList: true, subtree: true });
        form.addEventListener("input", typed);
      }, 50);
      stopWaiting = () => clearTimeout(check);
    },
    true,
  );
}

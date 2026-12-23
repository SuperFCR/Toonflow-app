import { ref } from "vue";

// A browser keeps six connections to one server over all its tabs, and an event stream holds one for as long as it is
// open: a third tab could not load anything any more. A tab in the background gives its streams back after a few
// seconds and opens them again when it is looked at.
export const tabAway = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

document.addEventListener("visibilitychange", () => {
  clearTimeout(timer);
  if (document.visibilityState === "hidden") timer = setTimeout(() => { tabAway.value = true; }, 5000);
  else tabAway.value = false;
});

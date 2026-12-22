"use strict";
// Zotero runs this in a scope of its own, the pane needs it on the window.
window.ReaderPatchesSettings = {
  branch: "extensions.zotero.readerPatches.",

  init(pane) {
    this.pane = pane;
    for (const box of pane.querySelectorAll("checkbox[preference]"))
      for (const event of ["syncfrompreference", "synctopreference"])
        box.addEventListener(event, () => this.update());
    this.update();
  },

  // Grey out what has no effect while the switch above it is off.
  update() {
    const isOn = (name) => !!Zotero.Prefs.get(this.branch + name, true);
    for (const box of this.pane.querySelectorAll("[data-needs] checkbox")) {
      let on = true;
      for (let e = box.closest("[data-needs]"); e; e = e.parentElement.closest("[data-needs]"))
        on &&= isOn(e.dataset.needs);
      box.disabled = !on;
      box.nextElementSibling.classList.toggle("disabled", !on);
    }
  },

  reset() {
    for (const box of this.pane.querySelectorAll("checkbox[preference]"))
      Zotero.Prefs.clear(box.getAttribute("preference"), true);
    this.update();
  },
};

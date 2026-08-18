(() => {
  "use strict";

  const PLUGIN_ID = "fake-deafen-long-press";

  let fakeDeaf = false;
  let timer = null;
  let longPressTriggered = false;

  const LONG_PRESS_MS = 650;

  /*
   * Try to locate Discord's voice connection module.
   * This is intentionally defensive because module names can change.
   */
  function findVoiceModule() {
    const roots = [
      globalThis.bunny,
      globalThis.Kettu,
      globalThis.Discord,
      globalThis
    ];

    const seen = new Set();

    function scan(obj, depth) {
      if (!obj || depth > 4) return null;

      const type = typeof obj;
      if (type !== "object" && type !== "function") return null;

      if (seen.has(obj)) return null;
      seen.add(obj);

      try {
        if (
          typeof obj.setSelfDeaf === "function" ||
          typeof obj.setSelfMute === "function"
        ) {
          return obj;
        }

        for (const key of Object.keys(obj)) {
          try {
            const value = obj[key];

            if (
              value &&
              (typeof value === "object" ||
                typeof value === "function")
            ) {
              const result = scan(value, depth + 1);
              if (result) return result;
            }
          } catch (_) {}
        }
      } catch (_) {}

      return null;
    }

    for (const root of roots) {
      const result = scan(root, 0);
      if (result) return result;
    }

    return null;
  }

  let voiceModule = null;
  let originalSetSelfDeaf = null;

  function installFakeDeafen() {
    voiceModule = findVoiceModule();

    if (!voiceModule || typeof voiceModule.setSelfDeaf !== "function") {
      console.log("[Fake Deafen] Voice module not found.");
      return false;
    }

    if (!originalSetSelfDeaf) {
      originalSetSelfDeaf = voiceModule.setSelfDeaf;
    }

    if (voiceModule.setSelfDeaf.__fakeDeafenPatch) {
      return true;
    }

    const original = voiceModule.setSelfDeaf;

    function fakeDeafenWrapper(value, ...args) {
      /*
       * Suppress only the REAL local deafen action.
       * The original Discord deafen button should still be able
       * to work when Fake Deafen is disabled.
       */
      if (fakeDeaf && value === true) {
        return;
      }

      return original.call(this, value, ...args);
    }

    fakeDeafenWrapper.__fakeDeafenPatch = true;
    fakeDeafenWrapper.__original = original;

    try {
      voiceModule.setSelfDeaf = fakeDeafenWrapper;
      return true;
    } catch (_) {
      return false;
    }
  }

  function enableFakeDeafen() {
    if (!installFakeDeafen()) return;

    fakeDeaf = true;

    console.log("[Fake Deafen] ON");

    /*
     * This attempts to make Discord's local UI show deafened.
     * Different Discord versions may require a different store.
     */
    try {
      if (globalThis.bunny?.Toasts?.open) {
        globalThis.bunny.Toasts.open({
          content: "Fake Deafen ON",
          type: 0
        });
      }
    } catch (_) {}
  }

  function disableFakeDeafen() {
    fakeDeaf = false;

    console.log("[Fake Deafen] OFF");

    try {
      if (
        voiceModule &&
        originalSetSelfDeaf &&
        voiceModule.setSelfDeaf.__fakeDeafenPatch
      ) {
        voiceModule.setSelfDeaf = originalSetSelfDeaf;
      }
    } catch (_) {}

    try {
      if (globalThis.bunny?.Toasts?.open) {
        globalThis.bunny.Toasts.open({
          content: "Fake Deafen OFF",
          type: 0
        });
      }
    } catch (_) {}
  }

  function toggleFakeDeafen() {
    if (fakeDeaf) {
      disableFakeDeafen();
    } else {
      enableFakeDeafen();
    }
  }

  /*
   * Attempts to detect Discord's microphone button.
   * We deliberately do NOT replace the normal click.
   */
  function attachLongPress() {
    const selectors = [
      '[aria-label*="Mute"]',
      '[aria-label*="Unmute"]',
      '[aria-label*="microphone"]',
      '[aria-label*="Microphone"]'
    ];

    const attach = (button) => {
      if (!button || button.__fakeDeafenLongPress) return;

      button.__fakeDeafenLongPress = true;

      button.addEventListener(
        "touchstart",
        () => {
          longPressTriggered = false;

          timer = setTimeout(() => {
            longPressTriggered = true;
            toggleFakeDeafen();
          }, LONG_PRESS_MS);
        },
        { passive: true }
      );

      button.addEventListener(
        "touchend",
        () => {
          if (timer) {
            clearTimeout(timer);
            timer = null;
          }
        },
        { passive: true }
      );

      button.addEventListener(
        "touchcancel",
        () => {
          if (timer) {
            clearTimeout(timer);
            timer = null;
          }
        },
        { passive: true }
      );
    };

    const scan = () => {
      for (const selector of selectors) {
        try {
          document
            .querySelectorAll(selector)
            .forEach(attach);
        } catch (_) {}
      }
    };

    scan();

    const observer = new MutationObserver(scan);

    try {
      observer.observe(document.body, {
        childList: true,
        subtree: true
      });
    } catch (_) {}

    globalThis.__fakeDeafenObserver = observer;
  }

  function start() {
    console.log("[Fake Deafen] Starting...");

    installFakeDeafen();

    setTimeout(attachLongPress, 1500);

    globalThis.__fakeDeafenState = {
      get enabled() {
        return fakeDeaf;
      },
      toggle: toggleFakeDeafen
    };
  }

  function stop() {
    fakeDeaf = false;

    if (timer) {
      clearTimeout(timer);
      timer = null;
    }

    try {
      globalThis.__fakeDeafenObserver?.disconnect();
    } catch (_) {}

    try {
      if (
        voiceModule &&
        originalSetSelfDeaf &&
        voiceModule.setSelfDeaf.__fakeDeafenPatch
      ) {
        voiceModule.setSelfDeaf = originalSetSelfDeaf;
      }
    } catch (_) {}

    delete globalThis.__fakeDeafenState;

    console.log("[Fake Deafen] Stopped.");
  }

  /*
   * Kettu-style global fallback.
   */
  globalThis[PLUGIN_ID] = {
    start,
    stop,
    toggle: toggleFakeDeafen
  };

  start();
})();
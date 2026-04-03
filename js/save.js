(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});

  const RUN_KEY = "autobattle.run.v1";
  const META_KEY = "autobattle.meta.v1";

  function readJson(key) {
    try {
      const rawValue = window.localStorage.getItem(key);
      if (!rawValue) {
        return null;
      }
      return JSON.parse(rawValue);
    } catch (error) {
      console.warn(`Failed to read save key "${key}". Resetting that entry.`, error);
      window.localStorage.removeItem(key);
      return null;
    }
  }

  function writeJson(key, value) {
    try {
      if (value == null) {
        window.localStorage.removeItem(key);
        return;
      }
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn(`Failed to write save key "${key}".`, error);
    }
  }

  function loadMetaState() {
    return AutoBattle.gameState.migrateMetaState(readJson(META_KEY));
  }

  function loadRunState(metaState) {
    return AutoBattle.gameState.migrateRunState(readJson(RUN_KEY), metaState);
  }

  function saveMetaState(metaState) {
    writeJson(META_KEY, metaState);
  }

  function saveRunState(runState) {
    writeJson(RUN_KEY, runState);
  }

  function clearAllData() {
    window.localStorage.removeItem(RUN_KEY);
    window.localStorage.removeItem(META_KEY);
  }

  AutoBattle.save = {
    RUN_KEY,
    META_KEY,
    loadMetaState,
    loadRunState,
    saveMetaState,
    saveRunState,
    clearAllData,
  };
})();

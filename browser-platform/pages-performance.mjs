// Apply the original client's supported low-resource settings once per browser.
// This changes preferences, never the IndexedDB game document or save data.
export const SETTINGS_KEY = 'ro-survivors:settings';
export const PROFILE_VERSION_KEY = 'coffee-surviors:performance-profile-v1';
export const LOW_RESOURCE = Object.freeze({
  fxQuality: 'low',
  resolution: 'low',
  fpsCap: true,
  fpsLimit: 30,
  weatherFx: false,
  damageNumbers: false,
  screenShake: false,
  autoPause: true,
  muteHidden: true,
});

export function applyLowResourceProfile(storage) {
  try {
    storage ??= globalThis.localStorage;
    if (storage.getItem(PROFILE_VERSION_KEY) === '1') return 'already-applied';
    const raw = storage.getItem(SETTINGS_KEY);
    const previous = raw === null ? {} : JSON.parse(raw);
    // Do not overwrite unreadable or unexpected existing preferences.
    if (!previous || typeof previous !== 'object' || Array.isArray(previous)) return 'unavailable';
    storage.setItem(SETTINGS_KEY, JSON.stringify({...previous, ...LOW_RESOURCE}));
    storage.setItem(PROFILE_VERSION_KEY, '1');
    return 'applied';
  } catch {
    // Storage may be blocked; the staged client still has low defaults.
    return 'unavailable';
  }
}

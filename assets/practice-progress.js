import { validCheckpoint, validVersion } from '../shared/practice-checkpoint.js';

export function createPracticeProgress({ key, transport, changed, warn }) {
  const empty = { version: null, checkpoint: null, dirty: false, epoch: null };
  function read() {
    try {
      const record = JSON.parse(localStorage.getItem(key));
      if (record && (record.version === null || validVersion(record.version)) &&
          validCheckpoint(record.checkpoint)) return record;
    } catch { /* A broken local snapshot must not prevent a cloud restore. */ }
    return empty;
  }
  let current = read();
  function store(record) {
    current = record;
    try { localStorage.setItem(key, JSON.stringify(record)); }
    catch { warn('Could not save practice locally. Keep this tab open until synced.'); }
  }
  function save(checkpoint) {
    if (!validCheckpoint(checkpoint)) {
      warn('Practice progress could not be saved. Keep this tab open.');
      return;
    }
    store({
      ...current, checkpoint, dirty: true, version: crypto.randomUUID(),
      base: current.dirty ? current.base : current.version,
    });
    changed(false);
  }
  window.addEventListener('storage', event => {
    if (event.key !== key) return;
    const record = read(), moved = record.version !== current.version;
    current = record;
    if (moved) changed(true);
  });

  // Called inside the existing single-flight sync, after the corresponding FSRS writes.
  async function sync(epoch) {
    if (!epoch) return;
    if (current.epoch && current.epoch !== epoch) {
      store(empty);
      changed(true);
    }
    const sent = current;
    const request = sent.dirty ? {
      epoch, version: sent.version, base: sent.base, checkpoint: sent.checkpoint,
    } : undefined;
    if (request) store({ ...sent, epoch, sending: sent.version });
    let remote;
    try { remote = await transport(request); }
    catch (error) {
      if (error.status !== 409) throw error;
      remote = error.payload;
    }
    if (remote?.epoch !== epoch || !(remote.version === null || validVersion(remote.version)) ||
        !validCheckpoint(remote.checkpoint)) throw new Error('Invalid practice progress response');
    if (!sent.dirty && current.version !== sent.version) return;
    if (sent.dirty && current.dirty && (remote.version === sent.version ||
        (sent.sending && remote.version === sent.sending))) {
      // More questions may have been answered while this upload was in flight.
      if (current.version !== remote.version) {
        store({ ...current, base: remote.version, sending: null, epoch });
        changed(false);
        return;
      }
    } else if (sent.dirty && current.version !== sent.version && !current.dirty) {
      return;
    } else if (sent.dirty && remote.checkpoint?.id && remote.checkpoint.id === current.checkpoint?.id &&
        current.checkpoint.index > remote.checkpoint.index) {
      store({ ...current, base: remote.version, sending: null, epoch });
      changed(false);
      return;
    } else if (sent.dirty) {
      warn('Practice changed on another device. The synced progress was restored.');
    }
    const moved = current.version !== remote.version;
    store({ epoch, version: remote.version, checkpoint: remote.checkpoint, dirty: false });
    if (moved) changed(true);
  }
  return { save, sync, load: () => current.checkpoint, pending: () => current.dirty };
}

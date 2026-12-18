// Lưu lịch sử thông báo trong IndexedDB (dùng chung cho trang và service worker).
const PcDB = (() => {
  const NAME = 'pcnotify', STORE = 'events';
  let dbp;
  function open() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => {
        const s = r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        s.createIndex('ts', 'ts');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(STORE, mode);
      const out = fn(t.objectStore(STORE));
      t.oncomplete = () => res(out && 'result' in out ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  }
  return {
    add: ev => tx('readwrite', s => s.add({ read: false, ...ev })),
    all: () => tx('readonly', s => s.getAll()).then(a => a.sort((x, y) => y.ts - x.ts)),
    markAllRead: async () => {
      const all = await tx('readonly', s => s.getAll());
      return tx('readwrite', s => all.filter(e => !e.read).forEach(e => s.put({ ...e, read: true })));
    },
    unread: () => tx('readonly', s => s.getAll()).then(a => a.filter(e => !e.read).length),
    clear: () => tx('readwrite', s => s.clear()),
    prune: async (keep = 500) => {
      const all = (await tx('readonly', s => s.getAll())).sort((x, y) => y.ts - x.ts);
      const old = all.slice(keep);
      if (old.length) await tx('readwrite', s => old.forEach(e => s.delete(e.id)));
    },
  };
})();

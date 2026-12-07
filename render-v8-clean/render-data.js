export function RenderData(input, change) {
  const proxies = new WeakMap(), raw = new WeakMap();
  const methods = new Set(['splice','push','pop','shift','unshift','sort','reverse','fill','copyWithin']);
  let depth = 0, changes = [];
  function notify(target, key, before, after) {
    changes.push({target,key,before,after});
    if (!depth) flush();
  }
  function flush() { if (changes.length) { const batch = changes; changes = []; change(batch); } }
  function wrap(value) {
    if (!value || typeof value !== 'object') return value;
    if (raw.has(value)) return value;
    if (proxies.has(value)) return proxies.get(value);
    const proxy = new Proxy(value, {
      get(target,key,receiver) {
        if (Array.isArray(target) && methods.has(key)) return (...args) => {
          depth++;
          try { return Array.prototype[key].apply(receiver,args); }
          finally { if (!--depth) flush(); }
        };
        return wrap(Reflect.get(target,key,receiver));
      },
      set(target,key,value) {
        const before = target[key], after = raw.get(value) || value;
        const ok = Reflect.set(target,key,after);
        if (ok && !Object.is(before,after)) notify(target,key,before,after);
        return ok;
      },
      deleteProperty(target,key) {
        const before = target[key], exists = Object.hasOwn(target,key);
        const ok = Reflect.deleteProperty(target,key);
        if (ok && exists) notify(target,key,before,undefined);
        return ok;
      }
    });
    proxies.set(value,proxy); raw.set(proxy,value); return proxy;
  }
  return wrap(input);
}

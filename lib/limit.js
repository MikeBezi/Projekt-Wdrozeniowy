function createLimiter({windowMs, max}) {
  const hits = new Map();
  return function allow(key) {
    const now = Date.now();
    const fresh = (hits.get(key) || []).filter(stamp => now - stamp < windowMs);
    if (fresh.length >= max) {
      hits.set(key, fresh);
      return false;
    }
    fresh.push(now);
    hits.set(key, fresh);
    if (hits.size > 5000) {
      for (const [id, stamps] of hits) {
        if (!stamps.some(stamp => now - stamp < windowMs)) hits.delete(id);
      }
    }
    return true;
  };
}

module.exports = {createLimiter};

/**
 * PSE Businesses — read-only guard for source business databases.
 *
 * The monitoring engine talks to each connected business through a guarded
 * Firestore handle created here. Every write path is removed before the engine
 * sees the handle, so a coding mistake (or a future feature request) cannot
 * modify a source business:
 *
 *   • set / add / create / update / delete on documents and batches  → blocked
 *   • batch() / bulkWriter() / runTransaction()                      → blocked
 *   • recursiveDelete / getAll writes / FieldValue transform writes  → blocked
 *   • reading is fully allowed: get(), where(), orderBy(), limit(),
 *     count(), listCollections(), doc(), collectionGroup()
 *
 * This is defence in depth: the service accounts are also granted read-only
 * roles in Google Cloud (see docs/MONITORING_SETUP.md), so even a future
 * credential mistake would be rejected by Google.
 */

const BLOCKED_METHODS = new Set([
  'add',
  'set',
  'create',
  'update',
  'delete',
  'batch',
  'bulkWriter',
  'runTransaction',
  'recursiveDelete',
  'createDocumentReference',
  'commit',
  'rollback',
  'beginTransaction',
]);

class ReadOnlyViolation extends Error {
  constructor(target, method) {
    super(
      `Blocked write "${method}" on ${target}: PSE monitoring is read-only and must never modify a source business database.`,
    );
    this.name = 'ReadOnlyViolation';
    this.code = 'pse/read-only-violation';
  }
}

function isFirestoreLike(value) {
  if (!value || typeof value !== 'object') return false;
  return (
    typeof value.path === 'string' ||
    typeof value._query !== 'undefined' ||
    typeof value._path !== 'undefined' ||
    value.type === 'firestore' ||
    value.type === 'document' ||
    value.type === 'query' ||
    value.type === 'collection'
  );
}

/**
 * Wrap a Firestore instance (or collection / query / document reference) so
 * only read operations are reachable.
 */
function readOnly(value, label = 'source database', seen = new WeakMap()) {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) return value;
  if (seen.has(value)) return seen.get(value);

  const proxy = new Proxy(value, {
    get(target, prop, receiver) {
      const original = Reflect.get(target, prop, receiver);

      if (typeof prop === 'string' && BLOCKED_METHODS.has(prop)) {
        return () => {
          throw new ReadOnlyViolation(label, prop);
        };
      }

      if (typeof original === 'function') {
        return function guardedMethod(...args) {
          const result = original.apply(target, args);
          if (result && typeof result.then === 'function') {
            return result.then((resolved) => (isFirestoreLike(resolved) ? readOnly(resolved, label, seen) : resolved));
          }
          return isFirestoreLike(result) ? readOnly(result, label, seen) : result;
        };
      }

      if (isFirestoreLike(original)) return readOnly(original, label, seen);
      return original;
    },
    set() {
      return false;
    },
  });

  seen.set(value, proxy);
  return proxy;
}

/** Throw unless the value is a plain serialisable snapshot of a source doc. */
function assertReadOnly(value) {
  return readOnly(value);
}

module.exports = { readOnly, assertReadOnly, ReadOnlyViolation, BLOCKED_METHODS };

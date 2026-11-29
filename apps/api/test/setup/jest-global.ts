// The tests run as ES modules ("type": "module"), which get no injected
// `jest` global; Jest provides the same object as import.meta.jest.
(globalThis as { jest?: unknown }).jest = (
  import.meta as ImportMeta & { jest: unknown }
).jest;

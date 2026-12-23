# Update feeds

- `reader-kit.json` is the feed of Zotero itself.
- `reader-kit.signed.json` is what Reader Kit reads. It has a signature, see `scripts/sign-update.mjs`.

Publish a feed only after verifying the public package and its SHA-256. See [the release steps](../CONTRIBUTING.md#发版).

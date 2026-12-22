# Zotero update feeds

Each plugin checks its own `<slug>.json` file. The download URL includes the plugin name and version so releases of other plugins cannot redirect the update.

`reader-kit.signed.json` is what Reader Kit itself reads. It has a signature, see `scripts/sign-update.mjs`.

Publish a feed only after verifying the public XPI and its SHA-256. See [the release steps](../CONTRIBUTING.md#发版).

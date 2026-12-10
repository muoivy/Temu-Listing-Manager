# Seller Workspace - v1.3.26

## Supported actions

- **Product Editor / Incomplete**: uses existing target scanner and the durable Listing Queue.
- **Product Editor / Inactive**: uses the same Listing Queue and editor steps, without the Incomplete-only eligibility filter.
- **Base Price Update / Inactive**: reads Seller SKU rows, maps confirmed Seller Goods IDs to saved competitor source keys, and submits the frozen proposed Base Price.

Category correction and stock update actions were retired in v1.3.26. Their buttons, workflow branches, readiness gates and event handlers are not included in this version. General category and quantity columns remain as Seller table metadata.

## Safety rules

- Re-read the live Seller Mall ID from the chosen Temu Products tab; never infer shop identity from the tab URL or a product name.
- A scan cannot mix Mall IDs or accept incomplete pagination. Price updates must match the confirmed source-to-Seller mapping and the exact SKU.
- A confirmed Submit receipt is durable and scoped to the Seller Mall; a queued product is never silently re-submitted.
- A price update being processed is not proof that it is already in effect. Paused/uncertain results require explicit verification.
- Product research and image choices use the shared IndexedDB and are not deleted during this feature cleanup.

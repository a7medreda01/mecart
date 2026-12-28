# Storefront layouts

`HomeComponent` dispatches by `StoreLayout.homeTheme`:

- Packaged themes (`src/themes/<id>`, see its README) are data and CSS, rendered by `HomeSectionsComponent`. **New themes go there.**
- The four original layouts in this folder (classic, cards, editorial, discovery) keep their own components. Classic and cards use `HomeContentComponent`.

`sections/section-renderer.component.ts` is the only place that maps a section kind to its component.

Active content lives in `StoreLayout.sections`. Admin switching snapshots `sections`/`useCustomHome` into `homeProfiles` keyed by theme and restores the target profile. Identity colors and fonts are shared. The backend accepts the ids in `ThemeCatalog`.

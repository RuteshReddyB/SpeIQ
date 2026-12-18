## Section: Feed
Source: https://test5643.kite.space/dashboard/trending
Observed: 2026-12-18T09:14:05Z

### Composition
- **Reference shell:** Sticky left rail, sticky 76 px top bar, and a main area that scrolls with the page. Expanded rail: 232 px wide, with 14 px side insets. Navigation order: Dashboard, Composer, Analytics, Trending. Each row is 48 px tall with 4 px between rows, a 20 px outline icon, and 12 px between icon and label. The selected row is a black pill with white icon and label. Upgrade sits at the rail foot. Header: sidebar toggle and SpeIQ wordmark on the left; Home, Notifications and Account on the right; 44 px icon controls.
- **Reference page:** Back to Dashboard above the page title and a short secondary line. Main frame maxes out at 1,280 px including 28 px desktop side padding. Major sections are 24 px apart. Below the title, a full-width controls card precedes a 2:1 grid of results and sticky saved ideas.
- **Feed layout:** Keep the shell, back link and page-title anchor; put **Feed** in the fourth nav slot and title. Start the vertical stream directly under the title area, left-aligned to the main frame. Use the reference’s primary column as the reading-width guide (about 740 px at a 1,440 px viewport); let the stream grow to the available width on smaller screens. No new right rail or filters are required.

### Responsive behavior
- **Reference:** At desktop widths the toggle reduces the rail from 232 px to an 80 px icon-only strip, and main content reflows. The reference’s results and saved ideas stack at 1,100 px and below. At 820 px and below the rail moves off-canvas into a 272 px left drawer over a dark scrim. At 390 px the page has 14 px side padding, cards have 22 px internal padding, and the header stays at the top when scrolling.
- **Feed:** Keep one column at all widths. Reuse the shell’s toggle and drawer; keep navigation labels available to assistive technology when visually hidden. Wrap long text and any action row; fit media to card width. Use page scrolling, not a second scrolling pane. Preserve visible keyboard focus, Escape dismissal, and focus return to the toggle.

### Typography and color
- **Reference:** Inter Tight. Page title: 56 px at 1,440 px and 34 px at 390 px, weight 500, line height 1.02, tight tracking. Section headings: 24 px/500. Base text: 15 px with 1.5 line height; nav and controls use medium weight. Secondary copy uses muted gray, with supporting sizes around 13.5–16 px.
- **Reference palette:** Canvas and rail `#F5F7FA`; panels `#FFFFFF`; heading and active fill `#0A0A0A`; text `#2A2B2F`; muted `#6A6C73`; subtle borders `#E1E3E8`; control borders `#D0D2D7`; toggle fill `#ECEEF2`. Reuse the dashboard’s own values; preserve readable contrast.

### Surface, media, and motion
- **Reference:** Flat white panels, no shadows, 32 px radius and 28 px padding on desktop; 28 px radius and 22 px padding on phone. Inset rows use a hairline border and 22 px radius. Controls are pills or circles. Nav color changes take about 150 ms; rail transitions take about 250 ms, with motion disabled when reduced motion is requested.
- **Feed:** Use the white panel treatment for post cards with a steady gap (16–24 px suggested). Within each card: organization name first, optional avatar and timestamp if supplied, then post text and any actual post media. No empty media slots or simulated engagement. Use existing outline icons when needed; keep the rest of the rail’s icons and Feed’s icon size and alignment unchanged.

### Implementation constraints
- Reuse SpeIQ’s existing shell, wordmark, navigation components and styling. Set the Feed link as the current page. Do not reproduce trending filters, charts, saved ideas, demo signage or the reference’s attribution badge as Feed features.
- Render business or organization posts for personal users in the order returned by the backend. Do not add browser-behavior collection, invent ranking rules or imply demo content is live. Show distinct loading, empty and retryable error states with the same card styling. No new engagement actions without product support.

### Evidence and inferences
- The source renders **Trending** (singular) and labels itself a demo with sample data; it also displays a “Built with Kite” attribution linking to kite.ai. Its card, icon and navigation styling are the reference; its copy, branding assets and demo functionality are not new Feed requirements.
- The Feed column, post anatomy and data states above are implementation recommendations, not observed features of the reference. The signup brief establishes ranking and audience, but does not finish the individual post specification.

## Section: Whole site tokens (from the reference's own stylesheet)
- CSS variables: --color-page #f5f7fa, --color-ink #0a0a0a, --color-charcoal #2a2b2f, --color-line #d0d2d7, --color-mute #8e9097, --color-white #fff; dashboard-only: surface-2 #eceef2, muted #6a6c73, line #e1e3e8; radius lg 32px, md 22px; rail 232px / 80px compact; top bar 76px. Fonts: Inter Tight for heading and body (weights 400-700, mostly 500).
- Buttons: pill, 44px tall (38px small), 15px/500. Dark = #0a0a0a fill, white label, hover #2a2b2f. Light = #f5f7fa fill. Press scale .97.
- Focus ring: 2px solid #0a0a0a, offset 3px. Icons: 20px outline, 1.8px stroke, round caps.
- Dashboard dark hero card ("Get started") uses #0a0a0a fill, 32px radius, 36px padding, white heading 28-44px/500, an animated row of white vertical pill bars as decoration.
- Page title letter-spacing -0.04em; card heading letter-spacing -0.03em.

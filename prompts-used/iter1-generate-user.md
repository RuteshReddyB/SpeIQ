Build the SpeIQ website (speiq.in), a social media management product (create, schedule and publish to LinkedIn, Facebook, Instagram and X with AI help). It is a marketing site (Home, Features, About, Support) plus a demo product dashboard (/dashboard, /dashboard/composer, /dashboard/analytics, /dashboard/feed). All page text, paths, titles and behaviours are in the source content file: use it verbatim.

The design is an upgrade of the live reference https://test5643.kite.space (dashboard look and structure), and the saved visual specification describes it: Inter Tight, canvas #F5F7FA, flat white panels (no shadows) with 32px radius and 28px padding (28px/22px on phone), ink #0A0A0A, body #2A2B2F, muted #6A6C73, borders #E1E3E8 / #D0D2D7, pill buttons 44px, black pill active nav item. Follow the spec exactly; it governs the style. Marketing pages use the same language (light #F5F7FA canvas, white rounded panels, black pill buttons, Inter Tight, big 500-weight tight-tracked headings) so the whole site feels like one product.

Brand: use the SpeIQ wordmark logo (https://static.kite.ai/image/upload/v1797585174/app/team-6a3aedb1-025e-4514-93f4-379bc721af46/brand/speiqlogo-light-dzqj00tn-55d3aef72798.png) unchanged in the header, dashboard top bar and footer; never redraw or recolour it. Voice: calm, plain, confident. No stock photography; the marketing pages are typographic and icon-led with thin rounded outline icons (1.8px stroke), and may use product UI built as code.

## The change that matters: Feed replaces Trending
The dashboard shell (shared by all four dashboard pages) has a sticky left rail (232px expanded with 14px side insets, collapsing to an 80px icon-only strip on desktop via a toggle; at 820px and below a 272px left drawer over a dark scrim, with Escape to close and focus returned to the toggle), a sticky 76px top bar (toggle + SpeIQ wordmark left; Home, Notifications, Account 44px round icon buttons right with popovers), page-level scrolling. Nav rows are 48px tall, 4px gap, 20px outline icon + 12px gap + label, in this order: Dashboard, Composer, Analytics, Feed; Upgrade card at the rail foot. The active row is a black #0A0A0A pill with white icon and label. There is no Trending page, route, nav entry, filter, chart, saved-ideas panel or wording anywhere; /dashboard/trending permanently redirects to /dashboard/feed (redirects.csv). Do not add a "Built with Kite" badge. Keep the black demo strip at the very top as the source file says.

## Feed page (/dashboard/feed)
Native part of the dashboard, inspired by the home feeds of LinkedIn, Instagram and X without copying them: "Back to Dashboard" link above the 56px (34px phone) "Feed" title and the secondary line, inside the 1,280px max-width main frame. Below, a single vertical column of post cards, left-aligned to the frame, about 740px wide on desktop and full width on smaller screens, 20px gap, page scrolling only (no inner scroll pane). Posts are published by business and organisation accounts using SpeIQ and are shown to personal users in exactly the order the backend returns them; the UI never re-ranks, never adds filters, never collects browsing behaviour (no scroll/dwell/impression tracking, no cookies for it).

Each post card is a flat white panel, 32px radius desktop / 28px phone, 28px / 22px padding, no shadow. Structure top to bottom: header row with a 44px round organisation avatar (the supplied logo image, or when none a #ECEEF2 circle with the organisation's initials in ink), the organisation name (15px, weight 500, ink) and the timestamp (13.5px muted, a <time> element with a friendly relative text such as "2 h ago" and the full date as title); then the post copy (15px/1.5, #2A2B2F, preserves line breaks, long text clamps to 6 lines with a "Show more" text-button that expands it); then optional media only when the post has an image: full card width, 22px radius, keeps its aspect ratio (object-fit cover capped at 4:3 height), with alt text. A card without media has no media slot or placeholder at all. Restrained interaction cues only: a hairline top border (#E1E3E8) divider then a row of pill icon buttons (outline icons, #ECEEF2 hover) for Like, Comment, Share and Save that give local visual feedback only (toggle pressed state, aria-pressed, visible focus), show no counts and invent no numbers. Tapping the avatar or name does nothing special (no fake profile links).

Data: the page fetches JSON from a route handler /api/feed (ordered array: id, organisation {name, avatarUrl?}, publishedAt ISO, text, media? {url, alt, width, height}). The handler returns six clearly sample posts from fictional organisations (e.g. a neighbourhood bakery, a design studio, a local running club, a SaaS startup, a bookshop, a clinic) with realistic short copy; three include a hosted image created for them (landscape, natural photographic or illustrated, no text or logos in the image), three are text-only. A muted note under the title says "Sample posts. A connected SpeIQ account shows live posts here." and the code keeps the data behind one small typed function so a real backend can replace it. States, all in the same white card language: loading (three skeleton cards with soft pulse, motion off for reduced-motion), empty (centered card "No posts yet" with the explanatory line from the source file), error (card "We couldn't load your feed" with a "Try again" black pill button that refetches, role="alert"). Cards fade in with a short 150-250ms transition only; honour prefers-reduced-motion.

Other dashboard pages: keep Dashboard, Composer, Analytics as the source file describes, fully interactive in local state (connect toggles, calendar plan dialog, composer counters and previews, analytics range/platform filters, sortable table, hover chart). The Dashboard "Find a topic" step and card point to Feed instead of Trending.

Marketing pages: Home, Features, About, Support with a simple header (wordmark, Features, About, Support, "Dashboard" and "Get Started for Free" black pill) and footer, 
all copy from the source file; Support has a working contact form (Submit ticket / Send a message) and accordion FAQ; every "Get Started"/"Get Started for Free" CTA goes to /dashboard. Home sections are comfortable, generous, never cramped; mobile-first and responsive down to 390px with no horizontal scroll.

Fallback art direction (applies only when no visual specification is supplied): airy light-gray canvas, large 500-weight tightly tracked sans headings, white rounded panels and black pill controls.



## User uploaded assets

- Role: logo | URL: https://static.kite.ai/image/upload/v1797585616/app/8bcb7071-114f-4b85-ad06-5c2681099214/speiqlogo-light-dzqj00tn-55d3aef72798.png | Description: Primary logo
  Use this URL directly as the asset url. Set prompt to "external". Do NOT generate a new image.

## The live site's content

`/efs/team_6a3aedb1-025e-4514-93f4-379bc721af46/apps/app_8bcb7071-114f-4b85-ad06-5c2681099214/iterations/iter1/prompts-used/source-content.md` holds the live site's content: its pages, their copy, image and asset addresses, contact details and conversion paths, as it is today. It is the source for the existing pages, copy, URLs and assets. The requirements above decide the design, brand and art direction, and a page or copy they add or change wins over this content. Read it before you plan the pages.

## Visual specification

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

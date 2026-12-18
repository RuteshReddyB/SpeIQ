# SpeIQ: source content (verbatim from the live reference https://test5643.kite.space and brand site https://speiq.in)

Brand: SpeIQ. Tagline: "Every voice gains intelligence to communicate with clarity, context and confidence."
Contact: Email info@bsrsdigital.in. Address: Bangalore, Karnataka, India. Support response time: "We typically respond within 24-48 hours."
Logo: https://static.kite.ai/image/upload/v1797585174/app/team-6a3aedb1-025e-4514-93f4-379bc721af46/brand/speiqlogo-light-dzqj00tn-55d3aef72798.png (transparent black/grey wordmark with four-point spark; reuse unchanged, never redraw).
Compact app mark (speech bubble of rounded vertical bars): https://static.kite.ai/image/upload/v1797585174/app/team-6a3aedb1-025e-4514-93f4-379bc721af46/brand/icon-light-dpxccvhi-3c5a9517a198.png (use as favicon/compact mark).
The old site shows "Download on the App Store" and "Get it on Google Play" labels: show them as plain text labels (not links, no store URLs are known).

## Pages and addresses (keep exactly these paths)
- / Home, title "SpeIQ: Manage social media across all platforms", description "SpeIQ is a social media management app to create, schedule and publish to LinkedIn, Facebook, Instagram and X with AI-powered assistance. Get started free."
- /features, /about, /support
- /dashboard (Dashboard), /dashboard/composer (Composer), /dashboard/analytics (Analytics), /dashboard/feed (Feed, NEW; replaces the old /dashboard/trending, which must NOT exist anywhere on the site: no route, no nav entry, no link, no "Trending" label; redirect /dashboard/trending to /dashboard/feed permanently).

## Home
H1: Manage social media across all platforms from one app.
Platforms: LinkedIn, Facebook, Instagram, X (Twitter)
Lead: Create, schedule and publish to LinkedIn, Facebook, Instagram and X with AI-powered assistance.
CTA: Get Started for Free

### Everything you need, nothing you don't
Purpose-built tools to help you create better content, reach wider audiences, and grow your brand.
- AI-Powered Composer: Draft, refine, and optimize your posts with built-in AI assistance for maximum impact.
- Smart Scheduling: Schedule posts across platforms with an interactive calendar and intelligent auto-posting.
- Analytics Dashboard: Track engagement, reach, and audience growth with actionable real-time insights.
- Multi-Platform Posting: Publish to LinkedIn, Facebook, Instagram, and X simultaneously from a single composer.
- Personalised Feed: See posts from business and organisation accounts using SpeIQ, in the order SpeIQ recommends for you. (replaces the old "Trending Discovery" card)
- Real-Time Notifications: Get instant alerts on post performance, engagement milestones, and publishing status.

### From first draft to final numbers
Compose / Schedule / Publish / Track (each with the one-line text of the matching card above).

### Publish everywhere at once
Connect your accounts and manage your entire social presence from a single dashboard. LinkedIn, Facebook, Instagram, X (Twitter).
Stats: 4 platforms (LinkedIn, Facebook, Instagram and X); 6 tools to create, schedule, publish and track.
Closing: "Ready to level up your social strategy?" / "Join creators and businesses who manage their social presence smarter with SpeIQ." / Get Started for Free

## Features
H1: Six tools for creating, scheduling and publishing. Sub: Everything you need, nothing you don't. Purpose-built tools to help you create better content, reach wider audiences, and grow your brand. CTAs: Get Started; Download on the App Store.
Six tool cards as on Home. Good to know:
- Analytics for social media posts typically sync every 4–6 hours. Depending on platform API limits, especially LinkedIn and X, real-time engagement data may show a slight delay.
- AI usage limits reset on the 1st of every month at midnight UTC. SpeIQ has Basic and Pro plans, and Pro raises the monthly AI query allowance.
- Publishing needs your account connected on the dashboard. If a connection stops working, reconnect it to refresh the token.

## About
H1: Every voice gains intelligence to communicate with clarity, context and confidence.
Facts: Developed by AIResearxhLabs, a community initiative; Fiscal sponsor BSRS Digital Solutions; Based in Bangalore, Karnataka, India; Available on Web, iOS (App Store) and Android (Google Play).
Body: SpeIQ is a social media management platform developed by AIResearxhLabs, a community initiative fiscally sponsored by BSRS Digital Solutions. Create, refine, schedule and publish with AI-powered context, sentiment, and policy-aware review.
Data deletion: Connected-account tokens are managed on the server side. You can delete your account and data yourself from Settings, or request deletion by email.

## Support
H1: Support & Help Center. How can we help you? Find answers to common questions or reach out to our team directly.
Email info@bsrsdigital.in; Address Bangalore, Karnataka, India; Response time: We typically respond within 24-48 hours.
Form "Tell us what you need help with." buttons: Submit ticket / Send a message (a working contact form).
Common questions (accordion):
- My scheduled posts failed to publish. What went wrong? Usually, this happens if your social media account's OAuth token has expired or been revoked. Go to the Dashboard, locate the platform card, disconnect the affected account, and reconnect it to refresh the token. Also, ensure your posts comply with the platform's specific media and text guidelines.
- I've hit my AI drafting limit. When does it reset? AI usage limits reset on the 1st of every month at midnight UTC. If you are on the Basic plan, consider upgrading to Pro to increase your monthly AI query allowance.
- Why was my account temporarily restricted? Accounts may be temporarily restricted if our system detects spam-like posting behavior or repeated violations of social media platform API rate limits. Please contact support via the form on this page to appeal.
- Why is my Analytics data delayed? Analytics for social media posts are typically synced every 4-6 hours. Depending on the platform's API limits (especially LinkedIn and X), real-time engagement data might have a slight delay before appearing in your dashboard.
- My billing failed but my card was charged. What should I do? Occasionally, payment gateways take a few hours to sync. If your plan hasn't updated within 2 hours, please submit a ticket below with your transaction ID or email us directly at info@bsrsdigital.in.

## Dashboard shell (shared by /dashboard, /dashboard/composer, /dashboard/analytics, /dashboard/feed)
Top strip (black, white text, 13px): "Demo dashboard. Sample data only. Nothing connects to an account, posts, or schedules." with a white pill button "Reset demo" (resets local demo state).
Left rail nav, in order: Dashboard, Composer, Analytics, Feed. Foot: Upgrade card "Unlock more platforms, deeper analytics and priority support." with black pill button "Upgrade to Pro".
Top bar: sidebar toggle + SpeIQ wordmark on the left; icon buttons Home (to /), Notifications (popover: "Notifications" / "You're all caught up" / "Reminders and publishing updates will show up here."), Your account (popover: "Your account", "Demo menu, no real details", Account Settings, Billing & Plan, Sign out).

## /dashboard (Dashboard)
Title Dashboard; sub "Your accounts, ideas and posting plan in one place."
Dark card "Get started · 0 of 3 done": "Connect an account to plan your first postLink a platform, find a topic worth posting about, then drop your first idea on the calendar." Steps: 1 Connect an account (Choose a platform below); 2 Find a topic (Open your Feed); 3 Plan your first post (Pick a day on the calendar).
Platforms card: "Connect the accounts you post to." "0 of 4 connected": X (Twitter), LinkedIn, Instagram, Facebook, each "Not connected" with Connect button (local state toggle). Note: "In this demo, Connect only flips a local state. No real account is linked, and you can disconnect at any time."
Replace the old "Trending today / Personalize your feed" card by a "From your Feed" card: "Fresh posts from businesses and organisations on SpeIQ." with link button "Open Feed" to /dashboard/feed. No topics list, no personalize dialog, no interests.
Content calendar card: "Pick a day, then plan a post for it." Scheduled 0, "Nothing scheduled yet / Posts you plan will appear here, in date order." Plan a post dialog: Post idea, Time, Platforms, Cancel, Add to plan; note "Simulated. This only adds a placeholder to the list on this page. Nothing is sent, posted or scheduled."

## /dashboard/composer
Back to Dashboard; title Composer; sub "Draft a post once and see how it reads on each platform." chip "Demo · sample data". Draft card: "Write your post, then pick where it would go." Platforms toggles X (Twitter), LinkedIn, Instagram, Facebook. Post text area, "0 words · 0 hashtags", "0 characters", counters X 0 / 280, LinkedIn 0 / 3,000. "Need a start?" with three sample suggestions: "Three things we learned from our first month of posting on a steady schedule." / "Behind the scenes: how one voice note became a week of posts." / "A quick tip for small teams: write once, then adapt the post for each platform." "Suggest a draft" with tone chips Friendly, Professional, Playful and "Use a friendly sample". Buttons: Add to sample plan, Save draft, Clear. Note "This demo never posts, schedules or connects to an account. Limits shown are typical public limits, for guidance."
Preview card with X (Twitter)/LinkedIn tabs: "Your brand · Sample company · Just now", "Your post preview appears here as you type." actions Like Comment Repost Send; "Sample name and handle shown. Previews are approximations of each platform."
Saved drafts: "Kept on this page only and cleared when you leave or reset." 0, "No saved drafts / Save a draft above and it will appear here."

## /dashboard/analytics
Back to Dashboard; title Analytics; sub "Reach, engagement and growth across your platforms, in sample data." chip "Sample data"; range 7 days / 30 days / 90 days; platform filter All platforms, LinkedIn, Instagram, X (Twitter), Facebook.
KPIs: Total reach 79,788 (Up 12% on the previous period (sample)); Engagement rate 7.3% (5,847 interactions); Follower growth +431 (New followers in the last 30 days); Best day to post Wednesday (Highest sample engagement).
Chart "Performance over time" (Hover or tap the chart to read a point.) with metric toggle Reach / Engagement / Follower growth, line chart 30 days ago to Today.
Table "By platform" (sortable): LinkedIn 27,128 reach 4.8% +144; Instagram 22,341 6.1% +121; X (Twitter) 17,553 3.2% +90; Facebook 12,766 2.7% +65.
"Engagement by weekday" Mon-Sun bars, "Wednesday is strongest in this sample. Plan your most important post then."
Top posts: "Three steady posting days beat daily bursts" LinkedIn 18,400 reach 6.4% engaged; "Before and after: one idea, four platforms" Instagram 15,200 8.1%; "Behind the scenes of launch day (thread)" X (Twitter) 11,900 4.2%; "Customer story spotlight" Facebook 7,300 3.5%. Footer note "All figures on this page are synthetic and for demonstration only. No account is connected and no real data is shown."

## /dashboard/feed (NEW)
Back to Dashboard; title "Feed"; secondary line "Posts from businesses and organisations on SpeIQ, in the order SpeIQ recommends for you."
Single column of post cards (see brief). Data comes from a JSON route handler at /api/feed returning an ordered array of {id, organisation:{name, avatarUrl?}, publishedAt (ISO), text, media? {url, alt, width, height}}; the page renders the array in the order received, and re-sorts nothing. The handler returns a small clearly labelled set of sample posts (6 posts from fictional organisations, 3 of which have an image, 3 text-only), because no live backend is connected. A small muted note under the title area: "Sample posts. A connected SpeIQ account shows live posts here." States: loading skeleton cards, empty card ("No posts yet" / "When businesses and organisations you may like publish through SpeIQ, their posts will appear here."), error card ("We couldn't load your feed" / "Check your connection and try again." with a "Try again" pill button that refetches).

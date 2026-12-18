import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Section } from '@/components/blocks/Section';
import { getSiteSettings } from '@/lib/site-settings';

// Where a form posted without the page's script lands: the contact-form route
// (@appsmithorg/template-backend) answers a browser's own form post with a 303
// to `/kite-form/<result>`. Rendered inside the site's layout, so the visitor
// stays on the site's header, footer and theme, and the page states what is
// known, for a message or a newsletter signup: it went, it did not and why,
// or (after a timeout) it is not confirmed. Kept out of search: the sitemap
// lists CMS documents only, and the page says noindex.
//
// Cached like the CMS catch-all (`../../[[...slug]]/page.tsx`): rendered on
// first request, never at build (the build has no database).
export const dynamic = 'force-static';
export const revalidate = 30;

export function generateStaticParams(): { result: string }[] {
  return [];
}

// `reason` says why it did not go (and, in the Payload template, is followed
// by the site's contact details); `note` is what to expect after a success.
// A copy of FORM_RESULTS in @appsmithorg/template-shared/contact-form, kept
// equal to it by packages/kite-template-backend/tests/contact-form.test.ts.
// It becomes an import once the templates take template-shared 1.2.0: a build
// against the 1.1.0 they lock today would not find that module.
const RESULTS: Record<
  string,
  { heading: string; reason?: string; note?: string }
> = {
  sent: { heading: 'Thank you. Your message was sent.' },
  'sent-without-signup': {
    heading: 'Thank you. Your message was sent.',
    note: 'You were not signed up for our newsletter: this form is missing details the sign-up needs.',
  },
  'timed-out': {
    heading: 'We could not confirm your message was sent',
    reason:
      'The email service took too long to answer. Sending it again in the next 30 minutes is safe; it will not arrive twice.',
  },
  'too-many': {
    heading: 'Your message was not sent',
    reason:
      'This form has been sent too many times in the last few minutes. Please try again later.',
  },
  'too-large': {
    heading: 'Your message was not sent',
    reason:
      'Your message was too large to send. Please shorten it, or leave out the attachment, and send it again.',
  },
  incomplete: {
    heading: 'Your message was not sent',
    reason:
      'The form was missing an email address or other details it needs. Please go back, check the form and send it again.',
  },
  failed: {
    heading: 'Your message was not sent',
    reason:
      'Something went wrong on our side. Please go back and try again later.',
  },
  'signed-up': {
    heading: 'Thank you for signing up',
    note: 'If we need you to confirm your address, an email with a link is on its way.',
  },
  'signup-too-many': {
    heading: 'You were not subscribed',
    reason:
      'This form has been sent too many times in the last few minutes. Please try again later.',
  },
  'signup-incomplete': {
    heading: 'You were not subscribed',
    reason:
      'The sign-up form was missing details it needs, or its box was not ticked. Please go back, tick the box and try again.',
  },
  'signup-failed': {
    heading: 'You were not subscribed',
    reason:
      'Something went wrong on our side. Please go back and try again later.',
  },
};

type Args = { params: Promise<{ result: string }> };

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const result = RESULTS[(await params).result];
  return {
    title: result?.heading,
    robots: { index: false, follow: false },
  };
}

export default async function MessageResultPage({ params }: Args) {
  const result = RESULTS[(await params).result];
  if (!result) notFound();
  // As in the catch-all: a failed read throws rather than caching a copy
  // without the site's header and footer.
  const settings = await getSiteSettings();
  const { email, phone } = settings.contact ?? {};
  return (
    <main>
      <Section fallback="muted" innerClassName="max-w-3xl">
        <div role="status" className="py-12 text-center">
          <h1 className="text-3xl font-bold tracking-tight">
            {result.heading}
          </h1>
          {result.reason || result.note ? (
            <p className="mt-3 opacity-70">{result.reason ?? result.note}</p>
          ) : null}
        </div>
        {result.reason && (email || phone) ? (
          <div className="pb-12 text-center opacity-90">
            <p>You can also reach us directly:</p>
            {email ? (
              <p>
                <a href={`mailto:${email}`} className="underline">
                  {email}
                </a>
              </p>
            ) : null}
            {phone ? (
              <p>
                <a href={`tel:${phone}`} className="underline">
                  {phone}
                </a>
              </p>
            ) : null}
          </div>
        ) : null}
        <p className="pb-12 text-center">
          <Link href="/" className="underline">
            Back to the home page
          </Link>
        </p>
      </Section>
    </main>
  );
}

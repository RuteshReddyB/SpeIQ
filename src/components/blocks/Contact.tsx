import type { ContactBlock as ContactBlockType } from '@/payload-types';
import { Section } from './Section';

export function Contact({
  heading,
  body,
  email,
  phone,
  address,
  background,
}: ContactBlockType) {
  return (
    <Section
      background={background}
      fallback="muted"
      innerClassName="max-w-3xl"
    >
      <div className="text-center">
        {heading ? (
          <h2 className="text-3xl font-bold tracking-tight">{heading}</h2>
        ) : null}
        {body ? <p className="mt-3 opacity-70">{body}</p> : null}
        <div className="mt-6 space-y-1 opacity-90">
          {email ? (
            <p>
              <a
                href={`mailto:${email}`}
                className="underline"
                data-kite-cta-id="contact-email"
                data-kite-role="primary"
                data-kite-event="contact_email_clicked"
              >
                {email}
              </a>
            </p>
          ) : null}
          {phone ? (
            <p>
              <a
                href={`tel:${phone}`}
                className="underline"
                data-kite-cta-id="contact-phone"
                data-kite-role="secondary"
                data-kite-event="contact_phone_clicked"
              >
                {phone}
              </a>
            </p>
          ) : null}
          {address ? <p className="whitespace-pre-line">{address}</p> : null}
        </div>
      </div>
    </Section>
  );
}

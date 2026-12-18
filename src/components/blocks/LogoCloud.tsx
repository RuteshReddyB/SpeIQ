import type { LogoCloudBlock as LogoCloudBlockType } from '@/payload-types';
import { KiteImage } from './KiteImage';
import { Section } from './Section';

export function LogoCloud({ heading, logos, background }: LogoCloudBlockType) {
  return (
    <Section
      background={background}
      fallback="light"
      innerClassName="max-w-6xl"
    >
      {heading ? (
        <p className="text-center text-sm font-semibold uppercase tracking-wide opacity-70">
          {heading}
        </p>
      ) : null}
      <div
        className={`flex flex-wrap items-center justify-center gap-x-10 gap-y-6 ${
          heading ? 'mt-8' : ''
        }`}
      >
        {(logos ?? []).map((logo) => {
          // A fixed slot the logo is fitted into: a logo field is a bare URL,
          // so its width is unknown until the file loads, and a box with no
          // width moves the row when it does. The CDN copy fits the slot too.
          const img = (
            <KiteImage
              src={logo.imageUrl}
              alt={logo.alt ?? ''}
              width={128}
              height={32}
              fit="contain"
              className="h-8 w-32 object-contain opacity-70 transition-opacity hover:opacity-100"
            />
          );
          return logo.href ? (
            <a key={logo.id} href={logo.href} className="inline-flex">
              {img}
            </a>
          ) : (
            <span key={logo.id} className="inline-flex">
              {img}
            </span>
          );
        })}
      </div>
    </Section>
  );
}

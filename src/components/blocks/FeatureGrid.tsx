import type { FeatureGridBlock as FeatureGridBlockType } from '@/payload-types';

// "Good to know" / facts grid: numbered flat white panels on the canvas.
// iconUrl is intentionally ignored. Panels are not clickable, so no hover effect.
const STAGGER_MS = 60;

export function FeatureGrid({ heading, subheading, features }: FeatureGridBlockType) {
  const items = features ?? [];
  const cols = items.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2';
  const Item = heading ? 'h3' : 'h2';
  return (
    <section className="bg-page py-14 md:py-20">
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        {heading ? (
          <h2 className="reveal max-w-3xl text-[30px] font-medium leading-[1.12] tracking-[-0.03em] text-ink sm:text-4xl md:text-5xl">
            {heading}
          </h2>
        ) : null}
        {subheading ? (
          <p
            className="reveal mt-4 max-w-prose text-base leading-[1.55] text-muted md:text-lg"
            style={{ transitionDelay: `${STAGGER_MS}ms` }}
          >
            {subheading}
          </p>
        ) : null}
        <div
          className={`grid grid-cols-1 gap-4 md:gap-6 ${cols} ${heading || subheading ? 'mt-8 md:mt-12' : ''}`}
        >
          {items.map((feature, i) => (
            <div
              key={feature.id ?? i}
              className="reveal min-w-0 rounded-[28px] bg-white p-[22px] md:rounded-[32px] md:p-7"
              style={{ transitionDelay: `${i * STAGGER_MS}ms` }}
            >
              <span className="inline-flex min-h-8 items-center rounded-full bg-soft px-3 text-[13px] font-medium text-charcoal">
                {String(i + 1).padStart(2, '0')}
              </span>
              <Item className="mt-5 break-words text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-ink">
                {feature.title}
              </Item>
              {feature.description ? (
                <p className="mt-3 whitespace-pre-line break-words text-[15px] leading-[1.55] text-charcoal">
                  {feature.description}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

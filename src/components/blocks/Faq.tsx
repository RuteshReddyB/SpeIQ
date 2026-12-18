'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { FaqBlock as FaqBlockType } from '@/payload-types';

export function Faq({ heading, items }: FaqBlockType) {
  const [open, setOpen] = useState<number | null>(null);
  const list = items ?? [];

  return (
    <section className="py-14 md:py-20">
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        {heading ? (
          <h2 className="reveal text-[30px] font-medium leading-[1.12] tracking-[-0.03em] text-ink sm:text-4xl md:text-5xl">
            {heading}
          </h2>
        ) : null}
        <div className="mt-8 flex max-w-3xl flex-col gap-3 md:gap-4">
          {list.map((item, index) => {
            const isOpen = open === index;
            const panelId = `faq-panel-${index}`;
            const buttonId = `faq-button-${index}`;
            return (
              <div
                key={item.id ?? index}
                className="rounded-[28px] bg-white md:rounded-[32px]"
              >
                <h3>
                  <button
                    type="button"
                    id={buttonId}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    data-kite-expand="faq-question"
                    onClick={() => setOpen(isOpen ? null : index)}
                    className="flex min-h-14 w-full items-center justify-between gap-4 rounded-[28px] px-[22px] py-3 text-left text-[17px] font-medium leading-[1.3] text-ink md:rounded-[32px] md:px-7"
                  >
                    <span className="min-w-0 flex-1">{item.question}</span>
                    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-soft md:size-9">
                      <Plus
                        strokeWidth={1.8}
                        className={`size-5 transition-transform duration-[250ms] ease-out ${isOpen ? 'rotate-45' : ''}`}
                      />
                    </span>
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className={`grid transition-[grid-template-rows] duration-[250ms] ease-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                >
                  <div className="overflow-hidden">
                    <p className="whitespace-pre-line px-[22px] pb-6 text-[15px] leading-[1.55] text-charcoal md:px-7">
                      {item.answer}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

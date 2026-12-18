import type { ToolsBentoBlock as ToolsBentoBlockType } from '@/payload-types';

// ANIMATION STORYBOARD
const CARD_STEP_MS = 60;
const ROW_STEP_MS = 70;
const BAR_STEP_MS = 60;

const SPANS = [
  'md:col-span-4',
  'md:col-span-2',
  'md:col-span-2',
  'md:col-span-2',
  'md:col-span-2',
  'md:col-span-6',
];

type Visual = 'composer' | 'schedule' | 'analytics' | 'platforms' | 'feed' | 'notifications';

const css = `
@keyframes tb-caret { 0%,49% { opacity: 1; } 50%,100% { opacity: 0; } }
.tb-caret { animation: tb-caret 1s steps(1) infinite; }
@keyframes tb-bar { from { transform: scaleY(0); } to { transform: scaleY(1); } }
html.js .reveal:not(.is-revealed) .tb-bar { transform: scaleY(0); animation: none; }
.is-revealed .tb-bar, html:not(.js) .tb-bar { animation: tb-bar 700ms var(--ease-out-quart) both; }
@keyframes tb-slide { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: none; } }
html.js .reveal:not(.is-revealed) .tb-row { opacity: 0; }
.is-revealed .tb-row, html:not(.js) .tb-row { animation: tb-slide 500ms var(--ease-out-quart) both; }
`;

function ComposerVisual() {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <p className="text-[15px] leading-[1.4] text-ink">
        Three steady posting days beat daily bursts
        <span className="tb-caret ml-0.5 inline-block h-[1.1em] w-[2px] translate-y-[3px] bg-ink" aria-hidden="true" />
      </p>
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex min-h-8 items-center rounded-full bg-ink px-3 text-[13px] font-medium text-white">Refine</span>
        <span className="inline-flex min-h-8 items-center rounded-full border border-edge bg-white px-3 text-[13px] font-medium text-charcoal">Friendly</span>
      </div>
    </div>
  );
}

function ScheduleVisual() {
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="grid grid-cols-7 gap-1.5">
        {days.map((d, i) => (
          <span
            key={i}
            className={`flex aspect-square items-center justify-center rounded-full text-[13px] font-medium ${
              i === 2 ? 'bg-ink text-white' : 'bg-white text-charcoal'
            }`}
          >
            {d}
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between rounded-full bg-white px-4 py-2 text-[13.5px] text-ink">
        <span>Wed · 10:30</span>
        <span className="text-muted">Scheduled</span>
      </div>
    </div>
  );
}

function AnalyticsVisual() {
  const data = [
    ['Mon', 45],
    ['Tue', 58],
    ['Wed', 100],
    ['Thu', 62],
    ['Fri', 50],
    ['Sat', 36],
    ['Sun', 42],
  ] as const;
  return (
    <div className="grid h-full grid-cols-7 gap-2">
      {data.map(([label, h], i) => (
        <div key={label} className="flex h-full min-w-0 flex-col items-center justify-end gap-1.5">
          <div className="flex w-full flex-1 items-end">
            <div
              className="tb-bar w-full origin-bottom rounded-full"
              style={{
                height: `${h}%`,
                backgroundColor: label === 'Wed' ? '#0A0A0A' : '#D0D2D7',
                animationDelay: `${i * BAR_STEP_MS}ms`,
              }}
            />
          </div>
          <span className="text-[12px] text-muted">{label}</span>
        </div>
      ))}
    </div>
  );
}

function PlatformsVisual() {
  return (
    <div className="flex h-full flex-wrap content-center gap-2">
      {['LinkedIn', 'Facebook', 'Instagram', 'X'].map((p) => (
        <span
          key={p}
          className="inline-flex min-h-9 items-center rounded-full border border-ink bg-ink px-4 text-[14px] font-medium text-white"
        >
          {p}
        </span>
      ))}
    </div>
  );
}

function FeedVisual() {
  const rows = [
    ['NB', 'Northside Bakery', 'Fresh sourdough is out of the oven and ready for the morning rush'],
    ['FS', 'Fieldnote Studio', 'New identity work for a local print shop, behind the scenes'],
  ];
  return (
    <div className="flex h-full flex-col justify-center gap-2">
      {rows.map(([ini, name, line], i) => (
        <div
          key={name}
          className="tb-row flex items-center gap-3 rounded-[22px] bg-white p-2 pr-4"
          style={{ animationDelay: `${i * ROW_STEP_MS}ms` }}
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ink text-[14px] font-medium text-white">
            {ini}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-medium text-ink">{name}</span>
            <span className="block truncate text-[13px] text-muted">{line}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function NotificationsVisual() {
  const rows = [
    ['Post published · LinkedIn', 'bg-ink'],
    ['Engagement milestone reached', 'bg-charcoal'],
    ['Reminder: plan next week', 'bg-mute'],
  ];
  return (
    <div className="flex h-full flex-col justify-center gap-2">
      {rows.map(([text, dot], i) => (
        <div
          key={text}
          className="tb-row flex items-center gap-3 rounded-full bg-white px-4 py-2 text-[13.5px] text-ink"
          style={{ animationDelay: `${i * ROW_STEP_MS}ms` }}
        >
          <span className={`size-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
          <span className="min-w-0 truncate">{text}</span>
        </div>
      ))}
    </div>
  );
}

function renderVisual(v: Visual) {
  switch (v) {
    case 'composer':
      return <ComposerVisual />;
    case 'schedule':
      return <ScheduleVisual />;
    case 'analytics':
      return <AnalyticsVisual />;
    case 'platforms':
      return <PlatformsVisual />;
    case 'feed':
      return <FeedVisual />;
    case 'notifications':
      return <NotificationsVisual />;
    default:
      return null;
  }
}

export function ToolsBento({ heading, subheading, tools }: ToolsBentoBlockType) {
  const items = tools ?? [];
  return (
    <section className="py-14 md:py-20">
      <style>{css}</style>
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        <div className="mb-8 md:mb-12">
          <h2 className="max-w-3xl text-[30px] font-medium leading-[1.12] tracking-[-0.03em] text-ink sm:text-4xl md:text-5xl">
            {heading}
          </h2>
          {subheading ? (
            <p className="mt-4 max-w-prose text-base leading-[1.55] text-muted md:text-lg">{subheading}</p>
          ) : null}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6 md:gap-6">
          {items.map((tool, i) => {
            const wide = i === 5;
            return (
              <div
                key={tool.id ?? i}
                className={`reveal min-w-0 rounded-[28px] bg-white p-[22px] md:rounded-[32px] md:p-7 ${
                  SPANS[i] ?? 'md:col-span-2'
                } ${wide ? 'md:grid md:grid-cols-2 md:items-center md:gap-8' : 'flex flex-col'}`}
                style={{ transitionDelay: `${i * CARD_STEP_MS}ms` }}
              >
                {wide ? (
                  <div className="order-1 md:order-1">
                    <h3 className="text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-ink">{tool.title}</h3>
                    {tool.description ? (
                      <p className="mt-2 max-w-prose text-[15px] leading-[1.55] text-charcoal">{tool.description}</p>
                    ) : null}
                  </div>
                ) : null}
                <div
                  className={`h-[160px] overflow-hidden rounded-[22px] bg-page p-4 ${
                    wide ? 'order-2 mt-5 md:mt-0' : 'mb-5'
                  }`}
                >
                  {renderVisual(tool.visual as Visual)}
                </div>
                {!wide ? (
                  <div>
                    <h3 className="text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-ink">{tool.title}</h3>
                    {tool.description ? (
                      <p className="mt-2 text-[15px] leading-[1.55] text-charcoal">{tool.description}</p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import type { SupportFormBlock as SupportFormBlockType } from '@/payload-types';
import { Mail, MapPin, Clock, CheckCircle2 } from 'lucide-react';
import {
  TextField,
  TextAreaField,
  SelectField,
} from '@/components/form-controls';

const SHAKE_MS = 300;
const ENDPOINT = '/api/v1/kite-platform/contact-form/submit';
const TOPICS = ['Publishing', 'AI limits', 'Account', 'Analytics', 'Billing', 'Other'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const panel = 'rounded-[28px] md:rounded-[32px] bg-white p-[22px] md:p-7';
const inset = 'rounded-[22px] border border-line bg-white';
const fieldCls = 'flex flex-col gap-2';
const labelCls = 'text-[13.5px] font-medium text-ink';
const controlCls =
  'rounded-[22px] border border-edge bg-white px-4 py-3 text-ink placeholder:text-mute focus-visible:outline-2 focus-visible:outline-ink';
const msgCls = 'text-[13.5px] text-[#B42318]';

type Errors = { email?: string; message?: string };

export function SupportForm({
  heading,
  intro,
  email,
  address,
  responseTime,
  submitTicketLabel,
  sendMessageLabel,
}: SupportFormBlockType) {
  const [type, setType] = useState<'ticket' | 'message'>('ticket');
  const [errors, setErrors] = useState<Errors>({});
  const [shake, setShake] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);

  const typeLabel = type === 'ticket' ? submitTicketLabel : sendMessageLabel;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const mail = String(data.get('email') ?? '').trim();
    const topic = String(data.get('topic') ?? '');
    const message = String(data.get('message') ?? '').trim();
    const next: Errors = {};
    if (!EMAIL_RE.test(mail)) next.email = 'Enter a valid email address.';
    if (!message) next.message = 'Tell us how we can help.';
    setErrors(next);
    if (next.email || next.message) {
      setShake(false);
      requestAnimationFrame(() => setShake(true));
      setTimeout(() => setShake(false), SHAKE_MS);
      return;
    }
    setFailed(false);
    setSending(true);
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: mail,
          subject: `${typeLabel}${topic ? ` – ${topic}` : ''}`,
          text_body: message,
          json_body: { name, topic, requestType: typeLabel },
        }),
      });
      if (!res.ok) throw new Error('failed');
      (window as unknown as { __kite?: { conversion(goal: string): void } }).__kite?.conversion('contact');
      setDone(true);
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }

  const shakeCls = shake ? ' shake' : '';

  return (
    <section className="py-14 md:py-20">
      <div className="mx-auto w-full max-w-[1280px] px-[14px] sm:px-7">
        <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-[1fr_1.4fr]">
          <div className={panel}>
            <h2 className="text-[30px] sm:text-4xl font-medium leading-[1.12] tracking-[-0.03em] text-ink">
              {heading}
            </h2>
            {intro ? <p className="mt-3 text-[15px] leading-[1.55] text-muted">{intro}</p> : null}
            <ul className="mt-6 flex flex-col gap-3">
              <li className={`${inset} flex items-start gap-3 p-4`}>
                <Mail className="mt-0.5 size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <a
                  href={`mailto:${email}`}
                  data-kite-cta-id="support-email"
                  data-kite-role="secondary"
                  data-kite-event="support_email_clicked"
                  className="break-all text-ink transition-colors duration-150 hover:text-muted"
                >
                  {email}
                </a>
              </li>
              {address ? (
                <li className={`${inset} flex items-start gap-3 p-4`}>
                  <MapPin className="mt-0.5 size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span className="text-charcoal">{address}</span>
                </li>
              ) : null}
              {responseTime ? (
                <li className={`${inset} flex items-start gap-3 p-4`}>
                  <Clock className="mt-0.5 size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span className="text-charcoal">{responseTime}</span>
                </li>
              ) : null}
            </ul>
          </div>

          <div className={panel}>
            {done ? (
              <div className="flex flex-col items-start gap-3 py-6">
                <CheckCircle2 className="size-8 text-ink" strokeWidth={1.8} aria-hidden="true" />
                <p className="text-2xl font-medium tracking-[-0.02em] text-ink">Message received.</p>
                <p className="text-[15px] text-muted">We typically respond within 24-48 hours.</p>
              </div>
            ) : (
              <form
                onSubmit={onSubmit}
                noValidate
                data-kite-form-type="support"
                data-kite-conversion="contact"
                data-kite-event="contact_completed"
                data-kite-conversion-hook
                className="flex flex-col gap-4"
              >
                <div role="radiogroup" aria-label="Request type" className="flex flex-wrap gap-2">
                  {(
                    [
                      ['ticket', submitTicketLabel],
                      ['message', sendMessageLabel],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      role="radio"
                      aria-checked={type === val}
                      onClick={() => setType(val)}
                      className={`min-h-11 rounded-full border px-4 text-[15px] font-medium transition-colors duration-150 ${
                        type === val
                          ? 'border-ink bg-ink text-white'
                          : 'border-edge bg-white text-ink hover:bg-soft'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <TextField
                  label="Name"
                  name="name"
                  autoComplete="name"
                  className={fieldCls}
                  labelClassName={labelCls}
                  controlClassName={controlCls}
                  messageClassName={msgCls}
                />
                <TextField
                  label="Email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  error={errors.email}
                  className={fieldCls + (errors.email ? shakeCls : '')}
                  labelClassName={labelCls}
                  controlClassName={controlCls}
                  messageClassName={msgCls}
                />
                <SelectField
                  label="Topic"
                  name="topic"
                  placeholder="Choose a topic"
                  className={fieldCls}
                  labelClassName={labelCls}
                  controlClassName={controlCls}
                  messageClassName={msgCls}
                >
                  {TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </SelectField>
                <TextAreaField
                  label="How can we help?"
                  name="message"
                  rows={5}
                  required
                  error={errors.message}
                  className={fieldCls + (errors.message ? shakeCls : '')}
                  labelClassName={labelCls}
                  controlClassName={controlCls}
                  messageClassName={msgCls}
                />
                {failed ? (
                  <p role="alert" className="text-[13.5px] text-[#B42318]">
                    Something went wrong. Please try again.
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-full bg-ink px-6 text-[15px] font-medium text-white transition-[transform,background-color] duration-150 hover:bg-charcoal active:scale-[0.97] disabled:opacity-60"
                >
                  {sending ? 'Sending…' : typeLabel}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

'use client';

// Form controls shipped with the template. Build every form field from these:
// they carry the behaviour and structure that hand-rolled fields get wrong, and
// no look of their own. Style them for the site through `className` (the
// wrapper), `labelClassName`, `controlClassName` and `messageClassName`.
//
// Every control has a linked <label>, 16px text so iOS does not zoom the page
// on focus, a 44px minimum height, and `aria-invalid` plus a linked message
// when `error` is set.

import {
  useEffect,
  useId,
  useRef,
  type ComponentPropsWithoutRef,
  type MouseEvent,
  type ReactNode,
} from 'react';

type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  labelClassName?: string;
  controlClassName?: string;
  messageClassName?: string;
};

const CONTROL = 'block w-full min-h-11 text-base';

function join(...classes: (string | false | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

function describedBy(
  id: string,
  hint: ReactNode,
  error: ReactNode,
): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

function Field({
  id,
  label,
  hint,
  error,
  className,
  labelClassName,
  messageClassName,
  children,
}: Omit<FieldProps, 'controlClassName'> & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className={messageClassName}>
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className={messageClassName}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  className,
  labelClassName,
  controlClassName,
  messageClassName,
  id,
  type = 'text',
  ...props
}: FieldProps & ComponentPropsWithoutRef<'input'>) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <Field
      {...{
        id: fieldId,
        label,
        hint,
        error,
        className,
        labelClassName,
        messageClassName,
      }}
    >
      <input
        id={fieldId}
        type={type}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={join(CONTROL, controlClassName)}
        {...props}
      />
    </Field>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  className,
  labelClassName,
  controlClassName,
  messageClassName,
  id,
  rows = 4,
  ...props
}: FieldProps & ComponentPropsWithoutRef<'textarea'>) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <Field
      {...{
        id: fieldId,
        label,
        hint,
        error,
        className,
        labelClassName,
        messageClassName,
      }}
    >
      <textarea
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={join(CONTROL, controlClassName)}
        {...props}
      />
    </Field>
  );
}

// The caret sits in the select's own right padding and lets clicks through, so
// text never runs under it, whatever padding the site's classes set.
export function SelectField({
  label,
  hint,
  error,
  className,
  labelClassName,
  controlClassName,
  messageClassName,
  id,
  placeholder,
  children,
  style,
  ...props
}: FieldProps & ComponentPropsWithoutRef<'select'> & { placeholder?: string }) {
  const auto = useId();
  const fieldId = id ?? auto;
  const unset = props.value === undefined && props.defaultValue === undefined;
  return (
    <Field
      {...{
        id: fieldId,
        label,
        hint,
        error,
        className,
        labelClassName,
        messageClassName,
      }}
    >
      <div className="relative">
        <select
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fieldId, hint, error)}
          className={join(CONTROL, 'cursor-pointer', controlClassName)}
          defaultValue={placeholder && unset ? '' : undefined}
          {...props}
          style={{ appearance: 'none', paddingRight: '2.75rem', ...style }}
        >
          {placeholder ? (
            <option value="" disabled>
              {placeholder}
            </option>
          ) : null}
          {children}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2"
        >
          <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </Field>
  );
}

// A click anywhere on the field opens the browser's picker; natively only the
// small calendar icon does. Without `min`, past dates are not offered.
export function DateField({
  label,
  hint,
  error,
  className,
  labelClassName,
  controlClassName,
  messageClassName,
  id,
  type = 'date',
  min,
  onClick,
  ...props
}: FieldProps &
  Omit<ComponentPropsWithoutRef<'input'>, 'type'> & {
    type?: 'date' | 'datetime-local' | 'time' | 'month';
  }) {
  const auto = useId();
  const fieldId = id ?? auto;
  const ref = useRef<HTMLInputElement>(null);

  // Set after hydration: the server's "today" can be another day than the visitor's.
  useEffect(() => {
    if (
      min === undefined &&
      ref.current &&
      (type === 'date' || type === 'datetime-local')
    ) {
      const now = new Date();
      const day = new Date(
        now.getTime() - now.getTimezoneOffset() * 60_000,
      ).toISOString();
      ref.current.min = type === 'date' ? day.slice(0, 10) : day.slice(0, 16);
    }
  }, [min, type]);

  const open = (event: MouseEvent<HTMLInputElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    try {
      event.currentTarget.showPicker?.();
    } catch {
      // Not allowed here (already open, or the browser refuses); the field still works.
    }
  };

  return (
    <Field
      {...{
        id: fieldId,
        label,
        hint,
        error,
        className,
        labelClassName,
        messageClassName,
      }}
    >
      <input
        ref={ref}
        id={fieldId}
        type={type}
        min={min}
        onClick={open}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={join(CONTROL, 'cursor-pointer', controlClassName)}
        {...props}
      />
    </Field>
  );
}

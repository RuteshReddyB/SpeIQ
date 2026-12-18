// Contract for the template's form controls: the details hand-built fields got
// wrong in generated sites (a select caret over its text, labels not linked,
// small text that makes iOS zoom). Static render, no test runner, as
// Footer.test.tsx explains. Run locally: pnpm exec tsx src/components/form-controls.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DateField,
  SelectField,
  TextAreaField,
  TextField,
} from './form-controls';

let failures = 0;
function check(name: string, condition: boolean): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}`);
  }
}

const text = renderToStaticMarkup(
  <TextField
    id="name"
    name="name"
    label="Your name"
    hint="As on your booking"
  />,
);
check(
  'text: the label names the input',
  text.includes('for="name"') && text.includes('id="name"'),
);
check(
  'text: 16px text and 44px height',
  text.includes('text-base') && text.includes('min-h-11'),
);
check(
  'text: the hint is linked',
  text.includes('aria-describedby="name-hint"'),
);

const invalid = renderToStaticMarkup(
  <TextField
    id="email"
    name="email"
    label="Email"
    hint="We reply here"
    error="Enter an email"
  />,
);
check(
  'text: an error replaces the hint and is announced',
  invalid.includes('aria-invalid="true"') &&
    invalid.includes('aria-describedby="email-error"') &&
    invalid.includes('role="alert"') &&
    !invalid.includes('email-hint'),
);

const select = renderToStaticMarkup(
  <SelectField
    id="guests"
    name="guests"
    label="Guests"
    placeholder="Choose"
    controlClassName="px-4 border"
    style={{ color: 'red' }}
  >
    <option value="2">2</option>
  </SelectField>,
);
check(
  'select: the caret keeps its own padding, whatever the site sets',
  /padding-right:2\.75rem/.test(select) && /appearance:none/.test(select),
);
check('select: the site style still applies', /color:red/.test(select));
check(
  'select: the caret lets clicks through',
  select.includes('pointer-events-none'),
);
check(
  'select: the placeholder shows first and cannot be picked',
  /<option value="" disabled="" selected="">Choose<\/option>/.test(select),
);

const date = renderToStaticMarkup(
  <DateField id="arrive" name="arrive" label="Arrive" />,
);
check(
  'date: a date input with a linked label',
  date.includes('type="date"') && date.includes('for="arrive"'),
);
check(
  'date: no server-chosen minimum (set on the visitor’s clock)',
  !date.includes('min='),
);

const time = renderToStaticMarkup(
  <DateField id="slot" name="slot" label="Time" type="time" min="09:00" />,
);
check(
  'date: other picker types and an explicit min pass through',
  time.includes('type="time"') && time.includes('min="09:00"'),
);

const area = renderToStaticMarkup(
  <TextAreaField id="notes" name="notes" label="Notes" />,
);
check(
  'textarea: four rows by default, linked label',
  area.includes('rows="4"') && area.includes('for="notes"'),
);

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('form-controls: all checks passed');

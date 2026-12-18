import config from '@payload-config';
import '@payloadcms/next/css';
import {
  REST_DELETE,
  REST_GET,
  REST_OPTIONS,
  REST_PATCH,
  REST_POST,
  REST_PUT,
} from '@payloadcms/next/routes';
import { failWhenSessionLookupFails } from '@/payload/session-lookup';

// A session whose user lookup hit a database outage answers 503 rather than
// running anonymously; see src/payload/session-lookup.ts.
export const GET = failWhenSessionLookupFails(REST_GET(config));
export const POST = failWhenSessionLookupFails(REST_POST(config));
export const DELETE = failWhenSessionLookupFails(REST_DELETE(config));
export const PATCH = failWhenSessionLookupFails(REST_PATCH(config));
export const PUT = failWhenSessionLookupFails(REST_PUT(config));
export const OPTIONS = REST_OPTIONS(config);

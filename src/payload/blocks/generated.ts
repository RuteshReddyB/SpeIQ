import type { Block } from 'payload';

export const generatedBlocks: Block[] = [
  {
    slug: 'homeHero',
    interfaceName: 'HomeHeroBlock',
    fields: [
      {
        name: 'heading',
        type: 'text',
        required: true,
      },
      {
        name: 'subheading',
        type: 'textarea',
      },
      {
        name: 'ctaLabel',
        type: 'text',
        required: true,
      },
      {
        name: 'ctaHref',
        type: 'text',
        required: true,
      },
      {
        name: 'platforms',
        type: 'array',
        fields: [
          {
            name: 'name',
            type: 'text',
            required: true,
          },
        ],
      },
    ],
  },
  {
    slug: 'toolsBento',
    interfaceName: 'ToolsBentoBlock',
    fields: [
      {
        name: 'heading',
        type: 'text',
        required: true,
      },
      {
        name: 'subheading',
        type: 'textarea',
      },
      {
        name: 'tools',
        type: 'array',
        fields: [
          {
            name: 'title',
            type: 'text',
            required: true,
          },
          {
            name: 'description',
            type: 'textarea',
          },
          {
            name: 'visual',
            type: 'select',
            required: true,
            options: [
              'composer',
              'schedule',
              'analytics',
              'platforms',
              'feed',
              'notifications',
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'workflowScroll',
    interfaceName: 'WorkflowScrollBlock',
    fields: [
      {
        name: 'heading',
        type: 'text',
        required: true,
      },
      {
        name: 'steps',
        type: 'array',
        fields: [
          {
            name: 'label',
            type: 'text',
            required: true,
          },
          {
            name: 'title',
            type: 'text',
            required: true,
          },
          {
            name: 'text',
            type: 'textarea',
            required: true,
          },
          {
            name: 'visual',
            type: 'select',
            required: true,
            options: [
              'compose',
              'schedule',
              'publish',
              'track',
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'platformsBand',
    interfaceName: 'PlatformsBandBlock',
    fields: [
      {
        name: 'heading',
        type: 'text',
        required: true,
      },
      {
        name: 'body',
        type: 'textarea',
      },
      {
        name: 'platforms',
        type: 'array',
        fields: [
          {
            name: 'name',
            type: 'text',
            required: true,
          },
        ],
      },
      {
        name: 'stats',
        type: 'array',
        fields: [
          {
            name: 'value',
            type: 'text',
            required: true,
          },
          {
            name: 'label',
            type: 'text',
            required: true,
          },
        ],
      },
      {
        name: 'storeLabels',
        type: 'array',
        fields: [
          {
            name: 'label',
            type: 'text',
            required: true,
          },
        ],
      },
    ],
  },
  {
    slug: 'statementReveal',
    interfaceName: 'StatementRevealBlock',
    fields: [
      {
        name: 'kicker',
        type: 'text',
      },
      {
        name: 'statement',
        type: 'textarea',
        required: true,
      },
    ],
  },
  {
    slug: 'supportForm',
    interfaceName: 'SupportFormBlock',
    fields: [
      {
        name: 'heading',
        type: 'text',
        required: true,
      },
      {
        name: 'intro',
        type: 'textarea',
      },
      {
        name: 'email',
        type: 'text',
        required: true,
      },
      {
        name: 'address',
        type: 'text',
      },
      {
        name: 'responseTime',
        type: 'text',
      },
      {
        name: 'submitTicketLabel',
        type: 'text',
        required: true,
      },
      {
        name: 'sendMessageLabel',
        type: 'text',
        required: true,
      },
    ],
  },
  {
    slug: 'dashboardHome',
    interfaceName: 'DashboardHomeBlock',
    fields: [
      {
        name: 'title',
        type: 'text',
        required: true,
      },
      {
        name: 'subtitle',
        type: 'text',
      },
    ],
  },
  {
    slug: 'composerApp',
    interfaceName: 'ComposerAppBlock',
    fields: [
      {
        name: 'title',
        type: 'text',
        required: true,
      },
      {
        name: 'subtitle',
        type: 'text',
      },
      {
        name: 'chip',
        type: 'text',
      },
      {
        name: 'suggestions',
        type: 'array',
        fields: [
          {
            name: 'text',
            type: 'text',
            required: true,
          },
        ],
      },
    ],
  },
  {
    slug: 'analyticsApp',
    interfaceName: 'AnalyticsAppBlock',
    fields: [
      {
        name: 'title',
        type: 'text',
        required: true,
      },
      {
        name: 'subtitle',
        type: 'text',
      },
      {
        name: 'chip',
        type: 'text',
      },
    ],
  },
  {
    slug: 'feedApp',
    interfaceName: 'FeedAppBlock',
    fields: [
      {
        name: 'title',
        type: 'text',
        required: true,
      },
      {
        name: 'subtitle',
        type: 'text',
      },
      {
        name: 'note',
        type: 'text',
      },
      {
        name: 'emptyTitle',
        type: 'text',
      },
      {
        name: 'emptyBody',
        type: 'textarea',
      },
      {
        name: 'errorTitle',
        type: 'text',
      },
      {
        name: 'errorBody',
        type: 'text',
      },
      {
        name: 'samplePosts',
        type: 'array',
        fields: [
          {
            name: 'organisationName',
            type: 'text',
            required: true,
          },
          {
            name: 'hoursAgo',
            type: 'number',
            required: true,
          },
          {
            name: 'text',
            type: 'textarea',
            required: true,
          },
          {
            name: 'imageUrl',
            type: 'text',
          },
          {
            name: 'imageAlt',
            type: 'text',
          },
          {
            name: 'imageWidth',
            type: 'number',
          },
          {
            name: 'imageHeight',
            type: 'number',
          },
        ],
      },
    ],
  },
];

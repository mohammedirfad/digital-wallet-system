const json = (schema: Record<string, unknown>) => ({
  'application/json': { schema },
});

const success = (schema: Record<string, unknown> = { type: 'object' }) => ({
  description: 'Successful response',
  content: json({
    type: 'object',
    properties: {
      success: { type: 'boolean', example: true },
      message: { type: 'string' },
      data: schema,
      meta: { type: 'object' },
    },
    required: ['success', 'message', 'data'],
  }),
});

const errorResponse = {
  description: 'Error response',
  content: json({
    type: 'object',
    properties: {
      success: { type: 'boolean', example: false },
      message: { type: 'string' },
      code: { type: 'string' },
      requestId: { type: 'string' },
      errors: { type: 'array', items: { type: 'object' } },
    },
  }),
};

const bearer = [{ bearerAuth: [] }];
const currency = { type: 'string', enum: ['USD', 'EUR', 'GBP', 'INR', 'AED', 'CAD', 'AUD', 'SGD'] };
const amount = { type: 'number', minimum: 0.01, maximum: 1000000, multipleOf: 0.01, example: 25.5 };
const transaction = { type: 'object', additionalProperties: true, description: 'Transaction ledger entry' };
const userWallet = { type: 'object', additionalProperties: true, description: 'User or wallet data' };

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Digital Wallet API',
    version: '1.0.0',
    description:
      'Node.js, Express and MongoDB digital wallet API. Register or log in, then use the access token with the Authorize button for protected operations. Deposits are simulated.',
  },
  servers: [{ url: '/api/v1', description: 'Local API' }],
  tags: [
    { name: 'Health' },
    { name: 'Authentication' },
    { name: 'Users' },
    { name: 'Wallet' },
    { name: 'Transactions' },
    { name: 'Exchange rates' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Use the accessToken returned by register or login.' },
    },
    schemas: {
      Currency: currency,
      Error: errorResponse.content['application/json'].schema,
      Success: {
        type: 'object',
        properties: { success: { type: 'boolean' }, message: { type: 'string' }, data: { type: 'object' }, meta: { type: 'object' } },
      },
      FundRequest: {
        type: 'object', required: ['amount'], additionalProperties: false,
        properties: { amount, currency, description: { type: 'string', maxLength: 200 } },
      },
    },
    parameters: {
      idempotencyKey: {
        name: 'Idempotency-Key', in: 'header', required: false,
        description: 'Optional key (8–64 letters, digits, _ or -). Reuse it only for an identical retry; use a new key for each new operation. A different request with the same key returns 409.',
        schema: { type: 'string', minLength: 8, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' },
      },
    },
  },
  paths: {
    '/health': {
      get: { tags: ['Health'], summary: 'Check API and database status', servers: [{ url: '/' }], responses: { '200': success(), '503': errorResponse } },
    },
    '/auth/register': {
      post: {
        tags: ['Authentication'], summary: 'Register user and create their wallet',
        requestBody: { required: true, content: json({ type: 'object', required: ['name', 'email', 'password'], additionalProperties: false, properties: { name: { type: 'string', minLength: 2, maxLength: 50, description: 'Letters and spaces only.' }, email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8, maxLength: 72, description: 'Must contain lowercase, uppercase, number, and special character.' }, currency } }) },
        responses: { '201': success(userWallet), '400': errorResponse, '409': errorResponse, '429': errorResponse },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Authentication'], summary: 'Authenticate and receive access and refresh tokens',
        requestBody: { required: true, content: json({ type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8, maxLength: 72 } }, additionalProperties: false }) },
        responses: { '200': success(), '400': errorResponse, '401': errorResponse, '423': errorResponse, '429': errorResponse },
      },
    },
    '/auth/refresh': {
      post: { tags: ['Authentication'], summary: 'Rotate refresh token', requestBody: { content: json({ type: 'object', properties: { refreshToken: { type: 'string' } } }) }, responses: { '200': success(), '401': errorResponse } },
    },
    '/auth/logout': {
      post: { tags: ['Authentication'], summary: 'Revoke refresh token family', requestBody: { content: json({ type: 'object', properties: { refreshToken: { type: 'string' } } }) }, responses: { '200': success(), '401': errorResponse } },
    },
    '/auth/logout-all': {
      post: { tags: ['Authentication'], summary: 'Revoke every session for current user', security: bearer, responses: { '200': success(), '401': errorResponse } },
    },
    '/users/me': {
      get: { tags: ['Users'], summary: 'Get authenticated user and wallet details', security: bearer, responses: { '200': success(userWallet), '401': errorResponse, '429': errorResponse } },
    },
    '/wallet': {
      get: {
        tags: ['Wallet'], summary: 'Get wallet balance, optionally converted to another currency', security: bearer,
        parameters: [{ name: 'currency', in: 'query', schema: currency, description: 'Display balance in this currency.' }],
        responses: { '200': success(userWallet), '401': errorResponse, '429': errorResponse },
      },
    },
    '/wallet/currency': {
      patch: {
        tags: ['Wallet'], summary: 'Change wallet default currency', security: bearer,
        requestBody: { required: true, content: json({ type: 'object', required: ['currency'], properties: { currency }, additionalProperties: false }) },
        responses: { '200': success(userWallet), '400': errorResponse, '401': errorResponse },
      },
    },
    '/transactions/deposit': {
      post: {
        tags: ['Transactions'], summary: 'Add simulated funds to wallet', security: bearer,
        parameters: [{ $ref: '#/components/parameters/idempotencyKey' }],
        requestBody: { required: true, content: json({ $ref: '#/components/schemas/FundRequest' }) },
        responses: { '200': success(transaction), '201': success(transaction), '400': errorResponse, '403': errorResponse, '409': errorResponse, '422': errorResponse, '429': errorResponse },
      },
    },
    '/transactions/withdraw': {
      post: {
        tags: ['Transactions'], summary: 'Withdraw funds from wallet', security: bearer,
        parameters: [{ $ref: '#/components/parameters/idempotencyKey' }],
        requestBody: { required: true, content: json({ $ref: '#/components/schemas/FundRequest' }) },
        responses: { '200': success(transaction), '201': success(transaction), '401': errorResponse, '403': errorResponse, '409': errorResponse, '422': errorResponse, '429': errorResponse },
      },
    },
    '/transactions/transfer': {
      post: {
        tags: ['Transactions'], summary: 'Transfer funds to another user', security: bearer,
        parameters: [{ $ref: '#/components/parameters/idempotencyKey' }],
        requestBody: {
          required: true,
          content: json({
            type: 'object',
            required: ['amount'],
            additionalProperties: false,
            properties: {
              recipientEmail: { type: 'string', format: 'email', example: 'prasad@example.com' },
              recipientWalletNumber: { type: 'string', pattern: '^WLT\\d{12}$', example: 'WLT460705973397' },
              amount,
              currency,
              description: { type: 'string', maxLength: 200 },
            },
            anyOf: [{ required: ['recipientEmail'] }, { required: ['recipientWalletNumber'] }],
            description: 'Provide at least one recipient identifier. If both are supplied, they must belong to the same recipient.',
            example: {
              recipientEmail: 'prasad@example.com',
              recipientWalletNumber: 'WLT460705973397',
              amount: 2,
              currency: 'USD',
              description: 'string',
            },
          }),
        },
        responses: { '200': success(transaction), '201': success(transaction), '400': errorResponse, '403': errorResponse, '404': errorResponse, '409': errorResponse, '422': errorResponse, '429': errorResponse },
      },
    },
    '/transactions': {
      get: {
        tags: ['Transactions'], summary: 'List transaction history', security: bearer,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER_IN', 'TRANSFER_OUT', 'CONVERSION'] } },
          { name: 'direction', in: 'query', schema: { type: 'string', enum: ['credit', 'debit', 'neutral'] } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
        ],
        responses: { '200': success({ type: 'array', items: transaction }), '401': errorResponse },
      },
    },
    '/transactions/{id}': {
      get: {
        tags: ['Transactions'], summary: 'Get a transaction by ID', security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
        responses: { '200': success(transaction), '400': errorResponse, '401': errorResponse, '404': errorResponse },
      },
    },
    '/exchange-rates': {
      get: { tags: ['Exchange rates'], summary: 'Get supported currencies and exchange rates (USD base)', security: bearer, responses: { '200': success(), '401': errorResponse } },
    },
  },
};

import { Router } from 'express';
import helmet from 'helmet';
import { openApiDocument } from '../docs/openapi';

const router = Router();

// Swagger UI is loaded from the official CDN. Keep its relaxed CSP scoped to
// this documentation router; the API retains the application's normal CSP.
router.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
        imgSrc: ["'self'", 'data:', 'https://unpkg.com'],
        connectSrc: ["'self'"],
      },
    },
  }),
);

router.get('/openapi.json', (_req, res) => res.json(openApiDocument));

router.get('/', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Digital Wallet API — Swagger UI</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => SwaggerUIBundle({ url: '/api-docs/openapi.json', dom_id: '#swagger-ui' });
    </script>
  </body>
</html>`);
});

export default router;

import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import config from './config/env.js';
import { swaggerEnabled, swaggerSpec } from './config/swagger.js';
import { createCorsMiddleware } from './middleware/cors.middleware.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';
import { apiLimiter } from './middleware/rateLimit.middleware.js';
import sanitizeRequest from './middleware/sanitize.middleware.js';
import apiRoutes from './routes/index.js';

const app = express();

// За обратным прокси (Render, Nginx и т.п.) — корректный IP для rate limit
app.set('trust proxy', 1);
app.disable('x-powered-by');

const strictHelmet = helmet();
const docsHelmet = helmet({ contentSecurityPolicy: false });
// Swagger UI использует inline-скрипты — для /api-docs CSP отключена, для API — строгие заголовки
app.use((req, res, next) => (req.path.startsWith('/api-docs') ? docsHelmet : strictHelmet)(req, res, next));

// CORS: разрешены origin из CLIENT_URL (Next.js фронтенд) и same-origin (Swagger UI).
// Запросы без Origin (мобильное приложение, curl) не являются браузерными и пропускаются.
app.use(createCorsMiddleware({ allowedOrigins: config.clientUrls }));

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(sanitizeRequest);

if (!config.isTest) {
  app.use(morgan(config.isProduction ? 'combined' : 'dev'));
}

if (swaggerEnabled()) {
  app.get('/api-docs.json', (req, res) => res.json(swaggerSpec));
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, { customSiteTitle: 'Virtual City Ads API' })
  );
}

app.use('/api/v1', apiLimiter, apiRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;

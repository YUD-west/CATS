let cachedApp = null;
let startupError = null;

function sanitizeStartupDiagnostic(err) {
  const raw = String(err?.message || 'Backend initialization failed');
  const redacted = raw.replace(/mysql:\/\/\S+/gi, 'mysql://[REDACTED]');

  if (redacted.startsWith('Environment validation failed:')) {
    const keys = [...new Set([...redacted.matchAll(/\b([A-Z][A-Z0-9_]+):/g)].map((m) => m[1]))];
    return {
      code: 'ENV_VALIDATION_FAILED',
      message: 'Required server environment variables are missing or invalid.',
      invalidKeys: keys
    };
  }

  if (redacted.startsWith('Production config error:')) {
    const keys = ['CORS_ORIGIN', 'DATABASE_URL', 'CRON_SECRET', 'JWT_SECRET'].filter((k) =>
      redacted.includes(k)
    );
    return {
      code: 'PRODUCTION_CONFIG_ERROR',
      message: redacted,
      invalidKeys: keys
    };
  }

  return {
    code: 'FUNCTION_STARTUP_ERROR',
    message: redacted.slice(0, 240)
  };
}

export default async function handler(req, res) {
  if (!cachedApp && !startupError) {
    try {
      const mod = await import('../backend/src/app.js');
      cachedApp = mod.default;
    } catch (err) {
      startupError = err;
      console.error('CATS serverless startup failure:', err?.message || err);
    }
  }

  if (startupError) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({
      status: 'error',
      error: sanitizeStartupDiagnostic(startupError)
    });
  }

  return cachedApp(req, res);
}

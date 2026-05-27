import { logger } from './logger.js';
import { fetchWithTimeout } from './http.js';

function normalizePhoneForWazzap(phone) {
  if (!phone) return null;
  const raw = String(phone).trim();
  if (!raw) return null;
  if (raw.startsWith('+')) return raw;
  const digits = raw.replace(/\D+/g, '');
  return digits ? `+${digits}` : null;
}

export async function sendWazzapMessage({ config, toPhone, message }) {
  const phoneNumber = normalizePhoneForWazzap(toPhone);
  if (!phoneNumber) {
    throw new Error('Telefone do destinatário inválido para Wazzap API.');
  }

  const response = await fetchWithTimeout(
    config.wazzapApiUrl,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.wazzapApiKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        phoneNumber,
        message,
        disableAiResponse: config.wazzapDisableAiResponse,
      }),
    },
    config.fetchTimeoutMs
  );

  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Wazzap API falhou: HTTP ${response.status} - ${body.slice(0, 300)}`);
  }

  logger.info({ phoneNumber, status: response.status }, 'Mensagem enviada via Wazzap API');
}

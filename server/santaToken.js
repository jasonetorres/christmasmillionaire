import { HttpError } from './http.js';

const FINDSANTA_TOKEN_URL = 'https://www.findsanta.app/api/santa-token';

async function tokenFromElevenLabs() {
  const apiKey = process.env.ELEVENLABS_API_KEY || '';
  const agentId = process.env.ELEVENLABS_AGENT_ID || '';
  if (!apiKey || !agentId) return null;

  const base = process.env.ELEVENLABS_API_BASE || 'https://api.elevenlabs.io';
  const url = new URL('/v1/convai/conversation/token', base);
  url.searchParams.set('agent_id', agentId);
  const response = await fetch(url, {
    headers: { 'xi-api-key': apiKey },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new HttpError(502, 'ElevenLabs could not start the Santa call');
  }
  const body = await response.json().catch(() => ({}));
  if (typeof body.token !== 'string' || body.token.split('.').length < 3) {
    throw new HttpError(502, 'ElevenLabs did not return a Santa call token');
  }
  return body.token;
}

async function tokenFromFindSanta() {
  let response;
  try {
    response = await fetch(FINDSANTA_TOKEN_URL, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    response = null;
  }
  if (!response?.ok) {
    throw new HttpError(
      503,
      'Phone a Friend could not reach the findsanta.app Santa line. Set ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID on the christmasmillionaire Vercel project for Production and Preview.',
    );
  }
  const body = await response.json().catch(() => ({}));
  if (typeof body.token !== 'string' || body.token.split('.').length < 3) {
    throw new HttpError(502, 'findsanta.app did not return a Santa call token');
  }
  return body.token;
}

export async function issueSantaToken() {
  return { token: (await tokenFromElevenLabs()) ?? (await tokenFromFindSanta()) };
}

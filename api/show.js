import { assertHost } from '../server/auth.js';
import { errorResponse, json, readJson } from '../server/http.js';
import { PUBLIC_KEYS, readShow, writeShow } from '../server/showstate.js';

export async function GET() {
  try {
    const response = json(await readShow());
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request) {
  try {
    const body = await readJson(request);
    if (PUBLIC_KEYS.has(body?.key)) {
      const { status, line, isMuted, error, at } = body.value || {};
      const value = { status: String(status).slice(0, 12), line: String(line || '').slice(0, 80), isMuted: Boolean(isMuted), error: String(error || '').slice(0, 160), at: Number(at) || 0 };
      return json(await writeShow({ key: body.key, value, sentAt: Date.now() }));
    }
    assertHost(request);
    return json(await writeShow(body));
  } catch (error) {
    return errorResponse(error);
  }
}

import { assertHost } from '../server/auth.js';
import { audienceAction, getPlayalong, hostUpdate } from '../server/playalong.js';
import { errorResponse, json, readJson } from '../server/http.js';

function hostAuthorized(request) {
  try {
    assertHost(request);
    return true;
  } catch {
    return false;
  }
}

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const actorKey = url.searchParams.get('actor') || '';
    const host = url.searchParams.has('host');
    const response = json(await getPlayalong({ actorKey, host: host && hostAuthorized(request) }));
    response.headers.set('Cache-Control', actorKey || host ? 'no-store' : 'public, max-age=0, s-maxage=1');
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request) {
  try {
    const body = await readJson(request);
    if (body.action) return json(await audienceAction(body));
    assertHost(request);
    return json(await hostUpdate(body));
  } catch (error) {
    return errorResponse(error);
  }
}

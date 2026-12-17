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
    return json(await getPlayalong({
      actorKey: url.searchParams.get('actor') || '',
      host: hostAuthorized(request),
    }));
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

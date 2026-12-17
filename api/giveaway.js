import { assertHost } from '../server/auth.js';
import { getGiveaway, runGiveaway } from '../server/giveaway.js';
import { errorResponse, json, readJson } from '../server/http.js';

export async function GET() {
  try {
    const response = json(await getGiveaway());
    // One shared copy for every phone and display, refreshed every two seconds.
    response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=2');
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request) {
  try {
    assertHost(request);
    return json(await runGiveaway(await readJson(request), decodeURIComponent(request.headers.get('x-giveaway-code') || '')));
  } catch (error) {
    return errorResponse(error);
  }
}

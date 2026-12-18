import { assertHost } from '../server/auth.js';
import { errorResponse, json, readJson } from '../server/http.js';
import { readShow, writeShow } from '../server/showstate.js';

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
    assertHost(request);
    return json(await writeShow(await readJson(request)));
  } catch (error) {
    return errorResponse(error);
  }
}

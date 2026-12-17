import { getState } from '../server/game.js';
import { errorResponse, json } from '../server/http.js';

export async function GET(request) {
  try {
    const response = json(await getState());
    // /react asks for the shared copy so a crowd does not flood the database.
    const shared = new URL(request.url).searchParams.has('shared');
    response.headers.set('Cache-Control', shared ? 'public, max-age=0, s-maxage=1' : 'no-store');
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

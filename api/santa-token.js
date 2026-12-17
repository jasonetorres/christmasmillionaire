import { issueSantaToken } from '../server/santaToken.js';
import { errorResponse, json } from '../server/http.js';

export async function GET() {
  try {
    const response = json(await issueSantaToken());
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

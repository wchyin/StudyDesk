import { handle } from '../../server/api.js';
import { pagesLibrary } from '../../server/pages-files.js';
export function onRequest({ request, env }) {
  return handle(
    request,
    env.DB,
    env.DESK_PASSWORD,
    request.headers.get('CF-Connecting-IP') || 'local',
    pagesLibrary(env, request.url),
  );
}
